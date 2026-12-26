"use client";

import { useBundle } from "@/lib/client/app";

/** Which year group's subjects to offer. Nobody gets to importing without one. */
export const useYear = () => useBundle().user.yearGroup ?? 9;
