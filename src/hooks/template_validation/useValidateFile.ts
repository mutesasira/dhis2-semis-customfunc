import { useState } from "react"
import { madatoryFieldsValidator } from "../../utils/bulk/validateMandatoryFields"
import { useDataEngine } from "@dhis2/app-runtime"
import { useUrlParams } from "../commons/useQueryParams";

const checkTEI = async (engine: any, programId: string, ouID: string, filterParams: string[]): Promise<any[]> => {
    const queryResult = await engine.query({
        trackedEntities: {
            resource: 'tracker/trackedEntities',
            params: {
                program: programId,
                orgUnit: ouID,
                filter: filterParams
            },
            fields: ['trackedEntity', 'attributes', 'enrollments']
        }
    });
    if (queryResult?.trackedEntities?.instances?.length > 0 || queryResult?.trackedEntities?.trackedEntities?.length > 0) {
        return queryResult?.trackedEntities?.instances ? queryResult?.trackedEntities?.instances : queryResult?.trackedEntities?.trackedEntities
    }
    return []
}

const useValidateFile = (program: any, mutateType: "POST" | "UPDATE") => {
    const [loader, setLoader] = useState<boolean>(false)
    const engine = useDataEngine()
    const [validRecords, setValidRecords] = useState<any[]>([])
    const [invalidRecords, setInvalidRecords] = useState<any[]>([])
    const { displayName } = program
    const { urlParameters } = useUrlParams()
    const { sectionType, school } = urlParameters

    const resolveProfileKey = (data: any[], section?: string) => {
        const firstRow = data?.[0] ?? {}
        const keys = Object.keys(firstRow)
        const capitalizedSection = section ? section.charAt(0).toUpperCase() + section.slice(1) : ""
        const defaultKey = capitalizedSection ? `${capitalizedSection} profile` : ""
        if (defaultKey && keys.includes(defaultKey)) return defaultKey

        const profileKey = keys.find((key) => key.toLowerCase().endsWith("profile"))
        return profileKey || defaultKey || "Student profile"
    }

    const validador = async ({ module, data }: { module: string, data: any[] }) => {
        const profile = resolveProfileKey(data, sectionType)
        const { invalidData, uniqueAttributes, validData } = madatoryFieldsValidator(program, data, module, profile)
        setInvalidRecords(invalidData)

        if (module !== "enrollment") {
            setValidRecords(validData)
        } else {
            setValidRecords(mutateType === "UPDATE" ? validData : [])
        }

        if (mutateType === "POST" && module === "enrollment") {
            const filterParams = validData.map((student: any) => {
                const params = uniqueAttributes.flatMap((attributes: any) => {
                    const value = student?.[profile]?.[attributes.trackedEntityAttribute.id]
                    return value ? [`${attributes.trackedEntityAttribute.id}:EQ:${value}`] : null
                })?.filter(x => x !== null)
                return { student, params }
            })

            setLoader(true)
            for (const params of filterParams) {

                let isValid = true;
                for (const param of params?.params) {
                    const instances: any[] = await checkTEI(engine, program.id, params?.student?.Ids?.orgUnit ?? school, [param])
                    if (instances.length > 0) {
                        setInvalidRecords(prevState => [
                            ...prevState,
                            {
                                ...params.student,
                                errors: [
                                    {
                                        key: `${displayName ?? sectionType}`,
                                        error: `already exists in the system`
                                    }
                                ]
                            }
                        ])
                        isValid = false
                        break
                    }
                }
                if (isValid) {
                    setValidRecords(prevState => [
                        ...prevState,
                        {
                            ...params.student,
                        }
                    ])
                }
            }
            setLoader(false)
        }
    }
    return { validador, loader, validRecords, invalidRecords }
}
export { useValidateFile }
