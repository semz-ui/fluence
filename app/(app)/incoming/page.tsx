import { auth } from "@clerk/nextjs/server";
import { IncomingRequestsScreen } from "@/features/loans/IncomingRequestsScreen";

export const metadata = { title: "Incoming requests · LendLoop" };

export default async function IncomingPage() {
  await auth.protect();
  return <IncomingRequestsScreen />;
}
