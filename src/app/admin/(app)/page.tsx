import { APP_TIMEZONE } from "@/lib/time";
import { Overview } from "./Overview";

export default function AdminHome() {
  return <Overview tz={APP_TIMEZONE} />;
}
