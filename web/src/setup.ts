/**
 * What the Setup page reads of an instance: the providers that run models
 * on hardware a person runs themselves, and those of its models.
 */

import type { ModelSummary, ProviderStatus } from "./api/types";

/** The providers whose models run on a person's own hardware (Azathoth's local models guide). */
export const LOCAL_PROVIDERS: readonly string[] = ["local", "ollama"];

/** Returns the models served from a person's own hardware, by identifier. */
export function localModelsOf(models: readonly ModelSummary[]): ModelSummary[] {
  return models
    .filter((model) => LOCAL_PROVIDERS.includes(model.provider))
    .sort((one, other) => one.identifier.localeCompare(other.identifier));
}

/** Returns the providers of a person's own hardware, as the instance says them. */
export function localProvidersOf(providers: readonly ProviderStatus[]): ProviderStatus[] {
  return providers.filter((provider) => LOCAL_PROVIDERS.includes(provider.name));
}

/** Returns the efforts a model takes, least first, or "None". */
export function effortsOf(model: ModelSummary): string {
  return model.efforts.length === 0 ? "None" : model.efforts.join(", ");
}

/** Returns how many providers the instance reaches: "On: 3 of 11". */
export function providersOn(providers: readonly ProviderStatus[]): string {
  const on = providers.filter((provider) => provider.enabled).length;

  return `On: ${String(on)} of ${String(providers.length)}`;
}
