// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import ConsoleLogClient from "./ConsoleLogClient";

// Force dynamic so Next.js standalone build includes the server-side JS file
export const dynamic = "force-dynamic";

export default function ConsoleLogPage() {
  return <ConsoleLogClient />;
}
