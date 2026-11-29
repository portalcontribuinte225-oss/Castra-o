import { lazy, Suspense } from "react";
import type { ComponentProps } from "react";

const RequestForm = lazy(() => import("./procedure-request-form")
  .then(({ ProcedureRequestForm }) => ({ default: ProcedureRequestForm })));

export function ProcedureRequestForm(props: ComponentProps<typeof RequestForm>) {
  return (
    <Suspense fallback={<p role="status">Carregando formul?rio...</p>}>
      <RequestForm {...props} />
    </Suspense>
  );
}
