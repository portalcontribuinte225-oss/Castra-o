import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { api } from "./api";
import { ADOPTION_VISIT_CONFIRM_PATH, isFundaiGalleryLink, readAdoptionShareId } from "../shared/adoption-contract.js";
import { AdoptionGalleryPage } from "./features/public-home/adoption-gallery-page";
import { AdoptionVisitInvitation } from "./features/adoption/adoption-visit-invitation";

// A shared adoption link opens the public page on the animal as a visitor's, even in a browser that keeps a session.
const visitInvitation = window.location.pathname === ADOPTION_VISIT_CONFIRM_PATH;
const adoptionGallery = isFundaiGalleryLink(window.location);
if (adoptionGallery || visitInvitation || readAdoptionShareId(window.location.pathname)) api.ignoreSavedSession();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then((registration) => {
      registration.update().catch(() => {});
    }).catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {adoptionGallery ? <AdoptionGalleryPage /> : visitInvitation ? <AdoptionVisitInvitation token={window.location.hash.slice(1)} /> : <App />}
  </React.StrictMode>,
);
