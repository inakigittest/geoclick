import { buildMockAnalysisResult } from '../data/mockAnalysis'
import type { AnalysisResult, GeographicArea } from '../types/geography'

/**
 * Stand-in for the future FastAPI endpoint (e.g. `POST /api/analysis`).
 * The delay simulates network latency so loading states are exercised
 * during development. Swap the body of this function for a `fetch`/HTTP
 * client call once the backend exists — callers do not need to change.
 */
export async function analyzeArea(area: GeographicArea): Promise<AnalysisResult> {
  await delay(900)
  return buildMockAnalysisResult(area)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
