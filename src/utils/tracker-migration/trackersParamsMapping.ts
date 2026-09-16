import { transformQueryParams } from "./tranformParams"
import { TeiQueryProps } from "../../types/api/WithRegistrationTypes"

type MapRule = {
  to: string
  transform?: (value: any) => any
}

const normalizeTrackerFilterOperators = (value: any) => {
  if (typeof value !== "string") return value;

  // Tracker endpoints use lowercase operators in filter syntax (e.g. :like:).
  // Normalize legacy app-built filters such as `A123:LIKE:abc`.
  return value.replace(
    /:(LIKE|ILIKE|EQ|NE|GT|GE|LT|LE|IN|TOKEN):/g,
    (_match, operator) => `:${String(operator).toLowerCase()}:`
  );
}

export const rules: Record<string, MapRule> = {
  trackedEntities: {
    to: "trackedEntities",
    // Keep the original comma-separated list for tracker endpoints.
    transform: (v: string) => v,
  },

  orgUnitMode: {
    to: "ouMode",
  },


  paging: {
    to: "skipPaging",
    transform: (v: boolean) => !v,
  },

  enrollmentStatus: {
    to: "programStatus",
  },

  filter: {
    to: "filter",
    transform: normalizeTrackerFilterOperators,
  },
}



export const convertTrackerQueryProps = ({ queryProps, apiVersion }
  : { queryProps: TeiQueryProps, apiVersion: number }) => {
  // Tracker endpoints use the new tracker query param names (ouMode, skipPaging, etc.)
  // across the DHIS2 versions this app supports (2.38-2.42). Normalize legacy app params
  // before sending tracker requests to avoid version-specific 400s (e.g. orgUnitMode on /tracker/*).
  if (apiVersion >= 38) {
    return { ...transformQueryParams({ rules, params: queryProps }) as TeiQueryProps }
  }

  return { ...queryProps }
}
