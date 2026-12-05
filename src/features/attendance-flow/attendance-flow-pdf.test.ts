import { expect, it } from "vitest";
import { pdfPagesText } from "../municipal-documents/municipal-pdf-test-text";
import { attendanceFlowRule, attendanceFlowStages } from "./attendance-flow-content";
import { createAttendanceFlowPdf } from "./attendance-flow-pdf";

it("exports the same ordered flow stages and queue requirement on a single page", async () => {
  const pages = await pdfPagesText(await createAttendanceFlowPdf());
  expect(pages).toHaveLength(1);
  const text = pages[0].join(" ");
  const positions = attendanceFlowStages.map(({ title }) => text.indexOf(title));
  expect(positions.every((position) => position >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  expect(text).toContain(attendanceFlowRule);
});
