import { useMemo } from "react";
import { useRecoilValue } from "recoil";
import { ProgramRulesVariablesConfigState } from "../../../schema/programRulesVariablesSchema";
import { formatProgramRuleVariables } from "../../../utils/programRules/formatProgramRules";


export function useFormatProgramRulesVariables(program: string) {
    const programRulesVariablesConfigState = useRecoilValue(ProgramRulesVariablesConfigState);
    const programRulesVariables = useMemo(
        () => formatProgramRuleVariables(programRulesVariablesConfigState, program),
        [programRulesVariablesConfigState, program]
    );

    return {
        programRulesVariables,
    }
}
