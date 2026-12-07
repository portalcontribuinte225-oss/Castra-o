import { assertActiveMunicipality } from "../repositories/municipality-identity.js";
import { pickMunicipalityId } from "../tenant.js";

export async function requireOperationalMunicipality(req, res, next) {
  try {
    const { id } = await assertActiveMunicipality(pickMunicipalityId(req));
    req.operationalMunicipalityId = id;
  } catch (error) {
    const invalid = error.status === 400;
    return res.status(invalid ? 400 : 500).json({ error: invalid ? error.message : "Não foi possível identificar o município." });
  }
  next();
}
