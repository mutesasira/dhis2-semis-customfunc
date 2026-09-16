import { transformQueryParams } from "./tranformParams"
import { EventQueryProps } from "../../types/api/WithoutRegistrationTypes"

type MapRule = {
  to: string
  transform?: (value: any) => any
}

const normalizeTrackerFilterOperators = (value: any) => {
  if (typeof value !== "string") return value;

  return value.replace(
    /:(LIKE|ILIKE|EQ|NE|GT|GE|LT|LE|IN|TOKEN):/g,
    (_match, operator) => `:${String(operator).toLowerCase()}:`
  );
}

export const rules: Record<string, MapRule> = {
  trackedEntities: {
    to: "trackedEntity",
    transform: (v: string) => v.replaceAll(",", ";"),
  },

  // events: {
  //     to: "event",
  //     transform: (v: string) => v.replaceAll(",", ";"),
  // },

  orgUnitMode: {
    to: "ouMode",
  },

  // orgUnits: {
  //     to: "ou",
  //     transform: (v: string) => v.replaceAll(",", ";"),
  // },

  // enrollments: {
  //     to: "enrollment",
  //     transform: (v: string) => v.replaceAll(",", ";"),
  // },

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


export const convertEventQueryProps = ({ queryProps, apiVersion }
  : { queryProps: EventQueryProps, apiVersion: number }): EventQueryProps => {
  // Keep tracker event query params normalized for supported DHIS2 versions (2.38-2.42)
  // so hooks can continue using legacy app param names safely.
  if (apiVersion >= 38) {
    return { ...transformQueryParams({ rules, params: queryProps }) as EventQueryProps }
  }

  return { ...queryProps }
}
