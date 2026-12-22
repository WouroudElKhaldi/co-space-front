"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** One value from the address (?city=beirut). Empty on the server, so the page itself can be kept ready for everyone. */
export const useQuery = (name: string) => useSyncExternalStore(never, () => new URLSearchParams(location.search).get(name) ?? "", () => "");
