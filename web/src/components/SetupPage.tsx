import { formatPrice, modelPath, nameOf } from "../models";
import { useInstanceReplays, useModels, useProviders } from "../queries";
import { replayedOf, runsRead } from "../replays";
import { isLocal, useScope } from "../scope";
import { effortsOf, localModelsOf, localProvidersOf, providersOn } from "../setup";
import { spendDollars } from "../spending";
import { InstanceLink } from "./InstanceLink";
import { Notice } from "./Notice";
import styles from "./Spend.module.css";
import structure from "./Structure.module.css";

/** A guide on the web, opened beside the editor. */
function Guide({ href, children }: { readonly href: string; readonly children: string }) {
  return (
    <a className={styles.link} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/**
 * Every provider Azathoth knows, whether the instance reaches it, the
 * variables it reads, and its guide (Azathoth's ADR 0154). A variable's
 * value is never shown: the server never reads one out.
 */
function Providers() {
  const providers = useProviders();

  return (
    <section className={styles.section} aria-label="Providers">
      <h2 className={styles.heading}>Providers</h2>
      <p className={styles.quiet}>
        Azathoth turns a provider on from the environment it runs in. Each is named here with the
        variables it reads, never what they hold.
      </p>
      {providers.isPending && (
        <p className={styles.quiet} role="status">
          Asking which providers are on…
        </p>
      )}
      {providers.isError && (
        <Notice title="Couldn't ask which providers are on">
          <p>{providers.error.message}</p>
        </Notice>
      )}
      {providers.data !== undefined && (
        <>
          <p>{providersOn(providers.data)}</p>
          <table className={structure.table}>
            <thead>
              <tr>
                <th scope="col">Provider</th>
                <th scope="col">On</th>
                <th scope="col">Variables</th>
                <th scope="col">Guide</th>
              </tr>
            </thead>
            <tbody>
              {providers.data.map((provider) => (
                <tr key={provider.name}>
                  <th scope="row">{provider.name}</th>
                  <td>{provider.enabled ? "On" : "Off"}</td>
                  <td>
                    {provider.variables.map((variable, index) => (
                      <span key={variable}>
                        {index > 0 && ", "}
                        <code>{variable}</code>
                      </span>
                    ))}
                  </td>
                  <td>
                    {provider.guide === null ? (
                      "None"
                    ) : (
                      <Guide href={provider.guide}>{`How to set up ${provider.name}`}</Guide>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}

/**
 * The models the instance runs on hardware a person runs: the servers a
 * local models document declares, and Ollama's. Each with its efforts, its
 * prices, and whether the portfolio holds it.
 */
function LocalModels() {
  const providers = useProviders();
  const models = useModels();
  const local = localProvidersOf(providers.data ?? []);
  const on = local.some((provider) => provider.enabled);
  const guide = local.find((provider) => provider.guide !== null)?.guide ?? null;
  const found = localModelsOf(models.data?.items ?? []);

  return (
    <section className={styles.section} aria-label="Local models">
      <h2 className={styles.heading}>Local models</h2>
      <p className={styles.quiet}>
        Models served from your own hardware: each server a local models document declares, as{" "}
        <code>local/&lt;server&gt;/&lt;model&gt;</code>, and Ollama&apos;s, as{" "}
        <code>ollama/&lt;model&gt;</code>. A model declared free costs nothing more per call.
      </p>
      {models.isPending && (
        <p className={styles.quiet} role="status">
          Asking the providers which models they serve…
        </p>
      )}
      {models.isError && (
        <Notice title="Couldn't ask which models the providers serve">
          <p>{models.error.message}</p>
        </Notice>
      )}
      {providers.data !== undefined && !on && (
        <p>
          Neither a local models document nor Ollama is on.{" "}
          {guide !== null && <Guide href={guide}>How to turn them on</Guide>}
        </p>
      )}
      {models.data !== undefined && on && found.length === 0 && (
        <p>
          No server answered with a model. One that is off, or doesn&apos;t answer, lists nothing.
        </p>
      )}
      {found.length > 0 && (
        <table className={structure.table}>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col">Efforts</th>
              <th scope="col">Input, per million</th>
              <th scope="col">Output, per million</th>
              <th scope="col">Portfolio</th>
            </tr>
          </thead>
          <tbody>
            {found.map((model) => (
              <tr key={model.identifier}>
                <th scope="row">
                  <InstanceLink className={styles.link} to={modelPath(model.identifier)}>
                    {nameOf(model)}
                  </InstanceLink>{" "}
                  <code>{model.identifier}</code>
                </th>
                <td>{effortsOf(model)}</td>
                <td>{formatPrice(model.input_usd_per_million_tokens)}</td>
                <td>{formatPrice(model.output_usd_per_million_tokens)}</td>
                <td>{model.authorized ? "Authorized" : "Not authorized"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/**
 * What replaying recorded answers did in each workflow whose steps asked a
 * model, read from its configured and production runs (Azathoth's ADR
 * 0153), each linking to its Replays tab.
 */
function Replays() {
  const replays = useInstanceReplays();
  const asking = (replays.data ?? []).filter((each) => each.asked + each.replayed > 0);
  const spent = asking.reduce((total, each) => total + each.spent_usd, 0);
  const saved = asking.reduce((total, each) => total + each.saved_usd, 0);

  return (
    <section className={styles.section} aria-label="Replay">
      <h2 className={styles.heading}>Replay</h2>
      <p className={styles.quiet}>
        A step that replays gives one of its model&apos;s recorded answers again instead of asking,
        some of the time. Here is what that did in each workflow whose steps asked a model.
      </p>
      {replays.isPending && (
        <p className={styles.quiet} role="status">
          Reading the workflows&apos; runs…
        </p>
      )}
      {replays.isError && (
        <Notice title="Couldn't read what replay did">
          <p>{replays.error.message}</p>
        </Notice>
      )}
      {replays.data !== undefined &&
        (asking.length === 0 ? (
          <p>
            No workflow&apos;s steps have asked a model in its runs yet. A step replays once its
            Replay section says it does.
          </p>
        ) : (
          <>
            <ul className={styles.totals} aria-label="Replay totals">
              <li className={styles.tile} data-kind="estimated">
                <span className={styles.tileLabel}>Spent</span>
                <strong className={styles.tileValue}>{spendDollars(spent)}</strong>
              </li>
              <li className={styles.tile} data-kind="billed">
                <span className={styles.tileLabel}>Saved</span>
                <strong className={styles.tileValue}>{spendDollars(saved)}</strong>
              </li>
            </ul>
            <table className={structure.table}>
              <thead>
                <tr>
                  <th scope="col">Workflow</th>
                  <th scope="col">Runs read</th>
                  <th scope="col">Asked</th>
                  <th scope="col">Replayed</th>
                  <th scope="col">Spent</th>
                  <th scope="col">Saved</th>
                </tr>
              </thead>
              <tbody>
                {asking.map((each) => (
                  <tr key={each.workflow_id}>
                    <th scope="row">
                      <InstanceLink
                        className={styles.link}
                        to={`/workflows/${encodeURIComponent(each.workflow_id)}/replays`}
                      >
                        {each.name}
                      </InstanceLink>
                    </th>
                    <td>{runsRead(each)}</td>
                    <td>{each.asked}</td>
                    <td>{replayedOf(each)}</td>
                    <td>{spendDollars(each.spent_usd)}</td>
                    <td>{spendDollars(each.saved_usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ))}
    </section>
  );
}

/**
 * `/setup`: how the instance is set up to run models: which providers it
 * reaches, the models it runs on a person's own hardware, and what
 * replaying answers did. A remote's is its own, read from it.
 */
export function SetupPage() {
  const scope = useScope();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Setup</h1>
        <p className={styles.lead}>
          How {isLocal(scope) ? "your local instance" : scope.name} is set up to run models: the
          providers it reaches, the models it runs on your own hardware, and what replaying answers
          has saved.
        </p>
      </header>
      <Providers />
      <LocalModels />
      <Replays />
    </div>
  );
}
