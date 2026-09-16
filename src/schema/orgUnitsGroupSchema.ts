import { atom } from "recoil"

export interface OrgUnitsGroupsConfig {
    id?: string,
    code?: string,
    value: string,
    label: string,
    organisationUnits: Array<{
        value: string
        label: string
    }>
}

export const OrgUnitsGroupsConfigState = atom<OrgUnitsGroupsConfig[]>({
    key: "orgUnitGroupsConfig-get-state",
    default: []
})
