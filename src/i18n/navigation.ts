import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

// Links, redirects and the router that keep the language in the address.
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
