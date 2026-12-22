import { z } from "zod";
import { PERMISSIONS } from "./permissions";

const name = z.string().trim().min(2).max(80);
export const permissionList = z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length).transform((list) => [...new Set(list)]);

export const inviteBody = z.object({ name, email: z.string().trim().toLowerCase().email().max(200), roleId: z.string().uuid() }).strict();
export const memberBody = z.object({ roleId: z.string().uuid() }).strict();
export const createRoleBody = z.object({ name, description: z.string().trim().max(300).default(""), permissions: permissionList }).strict();
export const updateRoleBody = createRoleBody.partial().strict().refine((b) => Object.keys(b).length > 0, "Send something to change");
export const registerBody = z.object({ name, password: z.string().min(10).max(128) }).strict();
