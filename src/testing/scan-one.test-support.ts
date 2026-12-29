/**
 * The report of a repository read under one harness, as `lint` and `audit` get
 * it: a list of one. For the tests of what reads a report; a test of the scan
 * itself calls `scanPlugin`.
 */
import type { HarnessAdapter } from "../core/adapter.js";
import type { FileView } from "../core/file-view.js";
import {
  scanHarnesses,
  type HarnessToScan,
  type SharedScanOptions,
} from "../scan-harnesses.js";
import type { ScanReport } from "../scan.js";

/** What only this harness's scan is told. */
type OwnOptions = Partial<
  Omit<HarnessToScan, "layout" | "dialect" | "answerEffect">
>;

export const scanOne = (
  view: FileView,
  {
    layout,
    dialect,
    hookProtocol,
  }: Pick<HarnessAdapter, "layout" | "dialect"> &
    Partial<Pick<HarnessAdapter, "hookProtocol">>,
  {
    roots = [],
    readFork,
    onDemand,
    folderFiles,
    ...shared
  }: SharedScanOptions & OwnOptions = {},
): ScanReport =>
  scanHarnesses(
    view,
    [
      {
        layout,
        dialect,
        answerEffect: hookProtocol?.experimental_answerEffect,
        roots,
        readFork,
        onDemand,
        folderFiles,
      },
    ],
    shared,
  );
