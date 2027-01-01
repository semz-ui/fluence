import { auth } from "@clerk/nextjs/server";
import { ToolsScreen } from "@/features/tools/ToolsScreen";

export const metadata = { title: "All tools · LendLoop" };

export default async function ToolsPage() {
  await auth.protect();
  return <ToolsScreen />;
}
