import { redirect } from "next/navigation";
import { getAuthUser, hasRole, STAFF_ROLES } from "@/lib/auth/server";

export async function GET() {
  const user = await getAuthUser();
  if (!user) redirect("/sign-in");

  redirect(hasRole(user, STAFF_ROLES) ? "/admin" : "/account");
}
