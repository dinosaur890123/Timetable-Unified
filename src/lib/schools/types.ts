import type { SchoolData } from "@/lib/timetable/types";

export type SchoolConfig = {
  id: string;
  name: string;
  shortName: string;
  /** Hostnames that belong to this school. */
  hosts: string[];
  /** What this school calls roll call. */
  homeSlotName: string;
  /** Used until an admin saves something else. */
  defaults: SchoolData;
};
