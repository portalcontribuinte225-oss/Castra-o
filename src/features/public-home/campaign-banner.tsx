import { Button } from "../../components/button";

export function CampaignBanner({ onJoin }: { onJoin: () => void }) {
  return (
    <section className="mutirao-banner" aria-label="BusCão">
      <strong className="mutirao-banner-title">BusCão</strong>
      <Button variant="custom"
        className="mutirao-banner-join tw:border-[#c2410c] tw:bg-transparent tw:font-semibold tw:text-[#c2410c] tw:enabled:hover:bg-[#c2410c] tw:enabled:hover:text-[#fff7ed]"
        onClick={onJoin}>
        Quero participar
      </Button>
    </section>
  );
}
