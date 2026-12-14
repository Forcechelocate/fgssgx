// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { getConsistentMachineId } from "./machineId";

// Get machine ID using node-machine-id with salt
export async function getMachineId() {
  return await getConsistentMachineId();
}
