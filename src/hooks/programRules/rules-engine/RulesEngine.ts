import isEqual from "lodash.isequal";
import { useRecoilValue } from "recoil";
import { useState, useEffect, useMemo } from "react";
import { useFormatProgramRules } from "../hooks/useFormatProgramRules";
import { OptionGroupsConfigState } from "../../../schema/optionGroupsSchema";
import { OrgUnitsGroupsConfigState } from "../../../schema/orgUnitsGroupSchema";
import { useFormatProgramRulesVariables } from "../hooks/useFormatProgramRulesVariables";
import { useUrlParams } from "../../commons/useQueryParams";
import { useDataEngine } from "@dhis2/app-runtime";
import { formatKeyValueType } from "../../../utils/programRules/formatKeyValueType";

interface RulesEngineProps {
    variables: any[]
    values: Record<string, any>
    type: "programStage" | "programStageSection" | "attributesSection"
    program: string,
}

export const CustomDhis2RulesEngine = (props: RulesEngineProps) => {
    const { type, program } = props;
    const engine = useDataEngine();
    const getOptionGroups = useRecoilValue(OptionGroupsConfigState);
    const orgUnitsGroups = useRecoilValue(OrgUnitsGroupsConfigState);
    const { urlParameters } = useUrlParams();
    const { programRulesVariables } = useFormatProgramRulesVariables(program);
    const { newProgramRules } = useFormatProgramRules(program);
    const variableValueTypes = useMemo(() => {
        if (!Array.isArray(props.variables) || props.variables.length === 0) return {};

        try {
            return formatKeyValueType(props.variables as any);
        } catch {
            return {};
        }
    }, [props.variables]);

    const [currentValues, setCurrentValues] = useState({ ...props.values });
    const [updatedVariables, setUpdatedVariables] = useState<any[]>(Array.isArray(props.variables) ? [...props.variables] : []);
    const [currentOrgUnitGroups, setCurrentOrgUnitGroups] = useState<Array<{ id?: string, code?: string }>>([]);
    const currentOrgUnitId = useMemo(() => {
        const candidate = props.values?.orgUnit
            ?? props.values?.ou
            ?? props.values?.organisationUnit
            ?? props.values?.registeringSchool
            ?? props.values?.school
            ?? urlParameters?.school;

        return candidate ? String(candidate).trim() : "";
    }, [
        props.values?.orgUnit,
        props.values?.ou,
        props.values?.organisationUnit,
        props.values?.registeringSchool,
        props.values?.school,
        urlParameters?.school
    ]);

    useEffect(() => {
        if (!isEqual(updatedVariables, props.variables)) {
            setUpdatedVariables([...props.variables]);
        }
    }, [props.variables]);

    useEffect(() => {
        // Re-run rules when metadata arrives/changes; many forms only trigger rules on value edits.
        if (!Array.isArray(props.variables) || props.variables.length === 0) return;

        runRulesEngine({
            overrideVariables: props.variables,
            overrideValues: props.values
        });
    }, [newProgramRules, programRulesVariables, orgUnitsGroups, getOptionGroups, currentOrgUnitId]);

    useEffect(() => {
        if (!currentOrgUnitId) {
            setCurrentOrgUnitGroups([]);
            return;
        }

        let active = true;

        const ORG_UNIT_GROUPS_QUERY = {
            results: {
                resource: "organisationUnits",
                id: ({ id }: any) => id,
                params: {
                    fields: ["id,organisationUnitGroups[id,code]"],
                    paging: false
                }
            }
        } as const;

        void engine.query(ORG_UNIT_GROUPS_QUERY as any, { variables: { id: currentOrgUnitId } })
            .then((response: any) => {
                if (!active) return;
                setCurrentOrgUnitGroups(response?.results?.organisationUnitGroups ?? []);
            })
            .catch(() => {
                if (!active) return;
                setCurrentOrgUnitGroups([]);
            });

        return () => {
            active = false;
        };
    }, [engine, currentOrgUnitId]);

    function runRulesEngine(arg?: { overrideVariables?: any[], overrideValues?: Record<string, any> }) {
        const { overrideVariables = [], overrideValues = {} } = arg || {};
        const variablesToUse = overrideVariables.length ? overrideVariables : props.variables;
        const valuesToUse = Object.keys(overrideValues).length ? overrideValues : props.values;

        if (!isEqual(currentValues, valuesToUse)) {
            setCurrentValues({ ...valuesToUse });
        }
        if (!isEqual(updatedVariables, variablesToUse)) {
            setUpdatedVariables([...variablesToUse]);
        }

        if (type === "programStageSection") rulesEngineSections(variablesToUse, valuesToUse);
        else if (type === "programStage") rulesEngineDataElements(variablesToUse, valuesToUse);
        else if (type === "attributesSection") rulesEngineAttributesSections(variablesToUse, valuesToUse);
    }

    function logRulesPassSummary(pass: number, mode: string, source: any[], updated: any[], workingValues: Record<string, any>, valuesSnapshot: Record<string, any>) {
        const variablesChanged = !isEqual(updated, source);
        const valuesChanged = !isEqual(workingValues, valuesSnapshot);
        void pass;
        void mode;

        return { variablesChanged, valuesChanged };
    }

    function rulesEngineAttributesSections(variables: any[], values: Record<string, any>) {
        const workingValues = { ...(values || {}) };
        let source = Array.isArray(variables) ? [...variables] : [];
        let updated = source;

        for (let pass = 0; pass < 3; pass++) {
            const valuesSnapshot = { ...workingValues };
            updated = source.map(section => ({
                ...section,
                variable: section.variable.map((variable: any) => {
                    const copy = { ...variable };
                    return applyRulesToVariable(copy, workingValues);
                })
            }));

            const { variablesChanged, valuesChanged } = logRulesPassSummary(pass, "attributesSection", source, updated, workingValues, valuesSnapshot);
            source = updated;

            if (!variablesChanged && !valuesChanged) break;
        }

        setUpdatedVariables(updated);
    }

    function rulesEngineSections(variables: any[], values: Record<string, any>) {
        const workingValues = { ...(values || {}) };
        let source = Array.isArray(variables) ? [...variables] : [];
        let updated = source;

        for (let pass = 0; pass < 3; pass++) {
            const valuesSnapshot = { ...workingValues };
            updated = source.map(section => ({
                ...section,
                fields: section.fields.map((variable: any) => {
                    const copy = { ...variable };
                    return applyRulesToVariable(copy, workingValues);
                })
            }));

            const { variablesChanged, valuesChanged } = logRulesPassSummary(pass, "programStageSection", source, updated, workingValues, valuesSnapshot);
            source = updated;

            if (!variablesChanged && !valuesChanged) break;
        }

        setUpdatedVariables(updated);
    }

    function rulesEngineDataElements(variables: any[], values: Record<string, any>) {
        const workingValues = { ...(values || {}) };
        let source = Array.isArray(variables) ? [...variables] : [];
        let updated = source;

        for (let pass = 0; pass < 3; pass++) {
            const valuesSnapshot = { ...workingValues };
            updated = source.map(variable => {
                const copy = { ...variable };
                return applyRulesToVariable(copy, workingValues);
            });

            const { variablesChanged, valuesChanged } = logRulesPassSummary(pass, "programStage", source, updated, workingValues, valuesSnapshot);
            source = updated;

            if (!variablesChanged && !valuesChanged) break;
        }

        setUpdatedVariables(updated);
    }


    function parseValue(value: any, valueType?: string) {
        if (value === "") {
            return "''";
        }

        if (value === undefined || value === null) {
            return "undefined";
        }

        if (typeof value === "boolean" || typeof value === "number") {
            return value;
        }

        const stringValue = String(value);
        const lower = stringValue.toLowerCase();

        if (valueType === "BOOLEAN" || valueType === "TRUE_ONLY") {
            if (lower === "true") return true;
            if (lower === "false") return false;
        }

        if (
            ["NUMBER", "INTEGER", "INTEGER_POSITIVE", "INTEGER_ZERO_OR_POSITIVE"].includes(String(valueType || "")) &&
            !isNaN(stringValue as any) &&
            stringValue.trim() !== ""
        ) {
            return Number(stringValue);
        }

        return `'${stringValue.replace(/'/g, "\\'")}'`;
    }

    function normalizeAssignedValue(variable: any, value: any) {
        if (value === undefined || value === null) return "";

        const valueType = String(variable?.valueType || "");
        const options = variable?.options?.optionSet?.options || variable?.initialOptions?.optionSet?.options || [];

        if (valueType === "LIST") {
            const candidate = String(value);
            const matchedOption = options.find((option: any) =>
                [option?.value, option?.id, option?.label]
                    .filter(Boolean)
                    .some((optionValue) => String(optionValue) === candidate)
            );

            return matchedOption?.value ?? candidate;
        }

        if (valueType === "MULTI_SELECT" && Array.isArray(value)) {
            return value.map((item: any) => {
                const candidate = String(item);
                const matchedOption = options.find((option: any) =>
                    [option?.value, option?.id, option?.label]
                        .filter(Boolean)
                        .some((optionValue) => String(optionValue) === candidate)
                );

                return matchedOption?.value ?? candidate;
            });
        }

        if (valueType === "BOOLEAN" || valueType === "TRUE_ONLY") {
            if (typeof value === "string") {
                return value.toLowerCase() === "true";
            }
            return Boolean(value);
        }

        return value;
    }


    function evaluateExpression(expression: any, context: any, values: any, programRulesVariables: any) {
        if (expression === undefined || expression === null || expression === "") return null;
        if (typeof expression !== "string") return expression;

        const d2 = createD2(context, values);

        expression = expression.replace(/today\(\)/g, `d2.today()`);
        expression = expression.replace(/d2:(\w+)/g, "d2.$1");
        expression = expression.replace(/\bd2substring\(/g, "d2.substring(");
        expression = expression.replace(/\bd2subString\(/g, "d2.subString(");
        expression = expression.replace(/V\{event_date\}/g, "V{enrollment_date}");

        expression = expression.replace(/#\{([^}]+)\}/g, (_: string, key: string) => {
            const variableId = programRulesVariables[key];
            const value = values[variableId];
            return parseValue(value, variableValueTypes[variableId]);
        });

        expression = expression.replace(/A\{([^}]+)\}/g, (_: string, key: any) => {
            const variableId = programRulesVariables[key];
            const value = values[variableId];
            return parseValue(value, variableValueTypes[variableId]);
        });

        expression = expression.replace(/V\{([^}]+)\}/g, (_: string, key: any) => {
            const value = values[key];
            return parseValue(value, variableValueTypes[key]);
        });

        try {
            const func = new Function('d2', 'context', `return ${expression};`);
            return func(d2, context);
        } catch (error) {
            console.error('Error evaluating expression:', expression, error);
            return null;
        }
    }

    function createD2(context: any, values: Record<string, any>) {
        const today = new Date().toISOString().split('T')[0];
        const normalize = (value: any) => String(value ?? "").trim();

        return {
            hasValue: (value: any) => value !== null && value !== undefined && value !== '',
            yearsBetween: (date1: any, date2: any) => {
                const d1 = new Date(date1);
                const d2 = new Date(date2);
                let years = d2.getFullYear() - d1.getFullYear();
                if (d2.getMonth() < d1.getMonth() || (d2.getMonth() === d1.getMonth() && d2.getDate() < d1.getDate())) {
                    years--;
                }
                return years;
            },
            daysBetween: (date1: any, date2: any) => {
                const d1 = new Date(date1) as unknown as number;
                const d2 = new Date(date2) as unknown as number;
                return Math.ceil(Math.abs(d2 - d1) / (1000 * 60 * 60 * 24));
            },
            addDays: (date: any, days: any) => {
                const d = new Date(date);
                d.setDate(d.getDate() + parseInt(days));
                return d.toISOString().split('T')[0];
            },
            substring: (text: any, start: any, end: any) => {
                if (typeof text !== 'string') return '';
                const parsedStart = parseInt(start);
                const parsedEnd = end === undefined || end === null || end === "" ? undefined : parseInt(end);
                return text.substring(parsedStart, parsedEnd as any);
            },
            subString: (text: any, start: any, end: any) => {
                if (typeof text !== 'string') return '';
                const parsedStart = parseInt(start);
                const parsedEnd = end === undefined || end === null || end === "" ? undefined : parseInt(end);
                return text.substring(parsedStart, parsedEnd as any);
            },
            today: () => today,
            length: (value: any) => typeof value === 'string' ? value.length : 0,
            inOrgUnitGroup: (group: any, orgUnit?: any) => {
                const groupRef = normalize(group);
                const currentOrgUnit = normalize(
                    orgUnit
                    ?? values?.orgUnit
                    ?? values?.ou
                    ?? values?.organisationUnit
                    ?? values?.registeringSchool
                    ?? values?.school
                    ?? urlParameters?.school
                );
                if (!groupRef || !currentOrgUnit) {
                    return false;
                }

                const matchesGlobalGroupMembership = Boolean(orgUnitsGroups?.some((groupItem: any) => {
                    const matchesGroup = [groupItem?.id, groupItem?.code, groupItem?.value, groupItem?.label]
                        .filter(Boolean)
                        .some((candidate) => normalize(candidate) === groupRef);

                    if (!matchesGroup) return false;

                    return Array.isArray(groupItem?.organisationUnits)
                        && groupItem.organisationUnits.some((ou: any) => normalize(ou?.value) === currentOrgUnit);
                }));

                if (matchesGlobalGroupMembership) return true;

                // Fallback when organisationUnitGroups metadata list is unavailable/empty:
                // rely on the current org unit's direct group memberships.
                if (currentOrgUnit === currentOrgUnitId && Array.isArray(currentOrgUnitGroups)) {
                    const fallbackMatch = currentOrgUnitGroups.some((groupItem: any) =>
                        [groupItem?.id, groupItem?.code]
                            .filter(Boolean)
                            .some((candidate) => normalize(candidate) === groupRef)
                    );
                    return fallbackMatch;
                }
                return false;
            },
            validatePattern: (value: any, pattern: any) => {
                try {
                    return new RegExp(pattern).test(value);
                } catch (error) {
                    console.error('Invalid pattern:', pattern, error);
                    return false;
                }
            },
            concatenate: (...args: any) => args.join(""),
            left: (text: any, num: number) => typeof text === "string" ? text.substring(0, num) : "",
            right: (text: any, num: number) => typeof text === "string" ? text.substring(text.length - num) : "",
            floor: (value: number) => Math.floor(value),
        };
    }

    function applyRulesToVariable(variable: any, values: Record<string, any>) {
        const initialVisible = variable.visible !== false;
        let hideFieldMatched = false;
        const hiddenOptionMatchedIds = new Set<string>();
        const rulesForVariable = newProgramRules.filter(x => x.variable === variable.id);

        for (const rule of rulesForVariable) {
            const conditionResult = evaluateExpression(rule.condition, variable, values, programRulesVariables);

            switch (rule.programRuleActionType) {
                case "ASSIGN":
                    if (conditionResult) {
                        const newValue = evaluateExpression(rule.data, variable, values, programRulesVariables);
                        const normalizedValue = normalizeAssignedValue(variable, newValue);
                        values[variable.id] = normalizedValue;
                        variable["value"] = normalizedValue
                    }
                    variable.disabled = true;
                    break;

                case "SHOWOPTIONGROUP":
                    if (conditionResult) {
                        const options = getOptionGroups?.find(op => op.id === rule.optionGroup)?.options || [];
                        variable.options = { optionSet: { options } };
                    }
                    break;

                case "SHOWWARNING":
                    variable.warning = !!conditionResult;
                    variable.content = conditionResult ? rule.content : "";
                    break;

                case "SHOWERROR":
                    variable.error = !!conditionResult;
                    // variable.required = !!conditionResult;
                    variable.content = conditionResult ? rule.content : "";
                    break;

                case "HIDEFIELD":
                    hideFieldMatched = hideFieldMatched || !!conditionResult;
                    variable.visible = initialVisible && !hideFieldMatched;
                    if (hideFieldMatched && variable?.id) {
                        // Mask hidden controlling fields during this evaluation cycle so dependent
                        // rules re-evaluate as if the field is not available.
                        // Use empty string instead of undefined so rules that explicitly check
                        // `A{field} == ""` behave like Tracker Capture expectations.
                        values[variable.id] = "";
                        if (Object.prototype.hasOwnProperty.call(variable, "value")) {
                            variable.value = "";
                        }
                    }
                    break;

                case "HIDEOPTIONGROUP":
                    if (conditionResult && conditionResult[0]?.organisationUnits?.some((x: any) => x.value === values["orgUnit"])) {
                        const groupOptions = getOptionGroups?.find(op => op.id === rule.optionGroup)?.options || [];
                        const initial = variable.initialOptions?.optionSet?.options || [];
                        variable.options = {
                            optionSet: {
                                options: (variable.optionSet?.options || initial).filter(
                                    (o1: any) => !groupOptions.some((o2: any) => o2.value === o1.value)
                                )
                            }
                        };

                    } else if (!conditionResult && variable.initialOptions?.optionSet?.options) {
                        variable.options = { optionSet: { options: variable.initialOptions?.optionSet?.options || [] } };
                    }
                    break;

                case "HIDEOPTION": {
                    const optionId = rule.option;
                    const initial = variable.initialOptions?.optionSet?.options || [];
                    const currentOptions = variable.options?.optionSet?.options || initial;

                    if (!optionId) break;

                    const optionPreview = (currentOptions || []).slice(0, 10).map((opt: any) => ({
                        id: opt?.id,
                        value: opt?.value,
                        label: opt?.label
                    }));
                    const hasOptionIds = (currentOptions || []).some((opt: any) => !!opt?.id);
                    const directIdMatchCount = (currentOptions || []).filter((opt: any) => opt?.id === optionId).length;
                    const valueMatchCount = (currentOptions || []).filter((opt: any) => String(opt?.value ?? "") === String(optionId)).length;

                    console.log("[SEMIS Rules] HIDEOPTION evaluation", {
                        fieldId: variable?.id,
                        fieldName: variable?.displayName || variable?.label || variable?.name,
                        ruleId: rule?.id,
                        ruleCondition: rule?.condition,
                        conditionResult,
                        targetOptionId: optionId,
                        optionsCount: currentOptions?.length || 0,
                        hasOptionIds,
                        directIdMatchCount,
                        valueMatchCount,
                        optionPreview
                    });

                    if (conditionResult) {
                        hiddenOptionMatchedIds.add(String(optionId));
                    }

                    if (hiddenOptionMatchedIds.size > 0) {
                        const hiddenIds = Array.from(hiddenOptionMatchedIds);
                        variable.options = {
                            optionSet: {
                                ...(variable.options?.optionSet || variable.initialOptions?.optionSet || {}),
                                options: currentOptions.filter((opt: any) =>
                                    !hiddenIds.includes(String(opt?.id ?? "")) &&
                                    !hiddenIds.includes(String(opt?.value ?? ""))
                                )
                            }
                        };

                        console.log("[SEMIS Rules] HIDEOPTION applied", {
                            fieldId: variable?.id,
                            targetOptionId: optionId,
                            hiddenOptionIds: hiddenIds,
                            beforeCount: currentOptions?.length || 0,
                            afterCount: variable.options?.optionSet?.options?.length || 0
                        });

                        const currentValue = values?.[variable.id];
                        const hiddenOptionValues = (initial || [])
                            .filter((opt: any) =>
                                hiddenIds.includes(String(opt?.id ?? "")) ||
                                hiddenIds.includes(String(opt?.value ?? ""))
                            )
                            .flatMap((opt: any) => [String(opt?.id ?? ""), String(opt?.value ?? "")])
                            .filter(Boolean);
                        const hiddenSelected = Array.isArray(currentValue)
                            ? currentValue.some((v: any) => hiddenOptionValues.includes(String(v)))
                            : hiddenOptionValues.includes(String(currentValue ?? ""));

                        if (hiddenSelected) {
                            values[variable.id] = Array.isArray(currentValue)
                                ? currentValue.filter((v: any) => !hiddenOptionValues.includes(String(v)))
                                : "";
                            if (Object.prototype.hasOwnProperty.call(variable, "value")) {
                                variable.value = values[variable.id];
                            }
                        }
                    } else if (variable.initialOptions?.optionSet?.options) {
                        // Restore from initial options when condition is no longer true.
                        variable.options = {
                            optionSet: {
                                ...(variable.options?.optionSet || variable.initialOptions?.optionSet || {}),
                                options: variable.initialOptions.optionSet.options
                            }
                        };
                        console.log("[SEMIS Rules] HIDEOPTION restored", {
                            fieldId: variable?.id,
                            targetOptionId: optionId,
                            restoredCount: variable.options?.optionSet?.options?.length || 0
                        });
                    }
                    break;
                }
            }
        }
        return variable;
    }

    return {
        runRulesEngine,
        updatedVariables
    };
};
