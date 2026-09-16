import { useMemo } from "react";
import { useRecoilValue } from "recoil";
import { ProgramRulesConfigState } from "../../../schema/programRulesSchema";
import { formatProgramRules } from "../../../utils/programRules/formatProgramRules";

export function useFormatProgramRules(program: string) {
    const programRulesConfigState = useRecoilValue(ProgramRulesConfigState)
    const newProgramRules = useMemo(
        () => formatProgramRules(programRulesConfigState).filter(pRule => pRule.program === program),
        [programRulesConfigState, program]
    );

    return {
        newProgramRules,
    }
}
