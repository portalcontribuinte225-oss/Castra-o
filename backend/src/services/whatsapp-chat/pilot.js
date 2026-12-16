import { FUNDAI_SLUG } from "../whatsapp-flow/flow-contract.js";

export const isFundaiAccount = wabaId => String(wabaId) === "1128752859860519";

export const isFundai = (slug, wabaId) => slug === FUNDAI_SLUG && isFundaiAccount(wabaId);
