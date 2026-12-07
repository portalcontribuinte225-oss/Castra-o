import { Router } from "express";
import { WorkspaceMenu } from "../../../shared/config-permission-contract.js";
import { auth, requireWorkspaceMenu } from "../middleware/auth.js";
import { dashboardAdoption } from "../services/dashboard-adoption.js";

const router = Router();

router.get("/adoption", auth, requireWorkspaceMenu(WorkspaceMenu.DASHBOARD), async (req, res) => {
  try {
    res.json(await dashboardAdoption(req));
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.status ? error.message : "Não foi possível carregar os indicadores de adoção e as reservas de visita.",
    });
  }
});

export default router;
