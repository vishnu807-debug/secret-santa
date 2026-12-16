import { APP_TIMEZONE } from "@/lib/time";
import { Audit } from "./Audit";
export default function Page() {
  return <Audit tz={APP_TIMEZONE} />;
}
