// Browser-local run history
const DB_NAME = "SignalCraftHistory";
const STORE_NAME = "runs";

let databasePromise = null;
let writeQueue = Promise.resolve();

let historyStatus;
let historySummary;
let historyList;


// Open IndexedDB
function openDatabase() {

    if (!databasePromise) {

        databasePromise = new Promise((resolve, reject) => {

            if (!globalThis.indexedDB) {

                reject(new Error("IndexedDB is unavailable."));
                return;
            }

            const request = indexedDB.open(DB_NAME, 1);


            request.onupgradeneeded = () => {

                const db = request.result;

                if (!db.objectStoreNames.contains(STORE_NAME)) {

                    db.createObjectStore(STORE_NAME, {
                        keyPath: "id"
                    });
                }
            };


            request.onsuccess = () => {

                const db = request.result;

                db.onversionchange = () => {

                    db.close();

                    databasePromise = null;
                };

                resolve(db);
            };


            request.onerror = () =>
                reject(request.error);


            request.onblocked = () =>
                reject(new Error("History database is blocked."));

        }).catch(error => {

            databasePromise = null;

            throw error;
        });
    }

    return databasePromise;
}


// Retrieve saved runs
async function getRuns() {

    const db = await openDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readonly"
        );

        const request = transaction
            .objectStore(STORE_NAME)
            .getAll();

        request.onsuccess = () =>
            resolve(request.result);

        request.onerror = () =>
            reject(request.error);

        transaction.onabort = () =>
            reject(
                transaction.error ||
                new Error("History read interrupted.")
            );
    });
}


// Insert or update a run
async function putRun(run) {

    const db = await openDatabase();

    return new Promise((resolve, reject) => {

        const transaction = db.transaction(
            STORE_NAME,
            "readwrite"
        );

        transaction
            .objectStore(STORE_NAME)
            .put(run);

        transaction.oncomplete = () =>
            resolve();

        transaction.onerror = () =>
            reject(
                transaction.error ||
                new Error("History write failed.")
            );

        transaction.onabort = () =>
            reject(
                transaction.error ||
                new Error("History write interrupted.")
            );
    });
}


// Create a DOM element
function element(tag, text) {

    const node = document.createElement(tag);

    if (text !== undefined) {

        node.textContent = text;
    }

    return node;
}


// Format dates
function formatDate(value) {

    return value

        ? new Date(value).toLocaleString()

        : "—";
}


// Handle database errors
function showHistoryError(error) {

    console.warn("History unavailable:", error);

    historyStatus.textContent =

        "Local history could not be loaded or saved. " +

        "The outreach workflow can still run.";

    historyStatus.className = "error";
}


// Initialize dashboard
export function initializeHistory(section) {

    section.hidden = false;

    section.replaceChildren();


    const heading = element(
        "h2",
        "Past Runs Dashboard"
    );


    const note = element(

        "p",

        "Saved in this browser only. Last saved status is shown, " +

        "including runs that were interrupted. Nothing has been sent."

    );

    note.className = "description";


    historyStatus = element(
        "p",
        "Loading local history..."
    );

    historyStatus.setAttribute(
        "aria-live",
        "polite"
    );


    historySummary = element("h3", "");

    historyList = element("div");


    section.append(

        heading,

        note,

        historyStatus,

        historySummary,

        historyList

    );


    void refreshHistory();
}


// Save a run and update dashboard
export function saveRun(run) {

    const snapshot = structuredClone(run);


    // Queue writes in the correct order
    writeQueue = writeQueue.then(async () => {

        try {

            await putRun(snapshot);

            await refreshHistory();

        } catch (error) {

            showHistoryError(error);
        }

    }).catch(error => showHistoryError(error));


    return writeQueue;
}


// Refresh dashboard
async function refreshHistory() {

    try {

        const runs = await getRuns();


        // Most recent runs first
        runs.sort((a, b) =>
            b.startedAt.localeCompare(a.startedAt)
        );


        renderHistory(runs);


        historyStatus.textContent =
            "Local history is up to date.";

        historyStatus.className = "success";


    } catch (error) {

        showHistoryError(error);
    }
}


// Display saved records
function renderHistory(runs) {

    // Preserve expanded history cards
    const expanded = new Set(

        [...historyList.querySelectorAll("details[open]")]

            .map(node => node.dataset.runId)

    );


    historyList.replaceChildren();


    const approved = runs.filter(run =>

        run.status === "Approved"

    ).length;


    const stopped = runs.filter(run =>

        [

            "No research results",

            "No candidate signals",

            "No suitable hook",

            "Research failed",

            "Workflow failed",

            "Draft generation failed"

        ].includes(run.status)

    ).length;


    historySummary.textContent =

        "Total runs: " + runs.length +

        " | Approved: " + approved +

        " | Stopped: " + stopped;


    if (!runs.length) {

        historyList.appendChild(

            element(
                "p",
                "No runs saved yet. Start a new prospect workflow."
            )

        );

        return;
    }


    runs.forEach(run => {

        const details = element("details");

        details.className = "article-card";

        details.dataset.runId = run.id;

        details.open = expanded.has(run.id);


        const summary = element(

            "summary",

            run.companyName +

            " — " +

            run.prospectName +

            " | " +

            run.status

        );

        summary.style.cursor = "pointer";

        summary.style.fontWeight = "bold";


        details.append(

            summary,

            element(
                "p",
                "Started: " + formatDate(run.startedAt)
            ),

            element(
                "p",
                "Updated: " + formatDate(run.updatedAt)
            ),

            element(
                "p",
                "Role: " + (run.designation || "Not supplied")
            ),

            element(
                "p",
                "Offering: " + run.productDescription
            ),

            element(

                "p",

                "Unique articles: " +

                (run.articleCount ?? 0) +

                " | Candidate signals: " +

                (run.signalCount ?? 0)

            )

        );


        if (run.message) {

            details.appendChild(
                element("p", run.message)
            );
        }


        if (run.researchNotes?.length) {

            details.appendChild(

                element(
                    "p",
                    run.researchNotes.join(" ")
                )
            );
        }


        // Display previously selected hook
        if (run.hook) {

            details.append(

                element("h3", "Selected hook"),

                element(
                    "p",
                    run.hook.reviewedFact || run.hook.evidence
                ),

                element(

                    "p",

                    "Scope: " + run.hook.scope +

                    " | Score: " + run.hook.totalScore + "/100"

                ),

                element(
                    "p",
                    "Source: " + run.hook.source
                )
            );


            try {

                const url = new URL(run.hook.sourceUrl);

                if (

                    ["http:", "https:"].includes(url.protocol) &&

                    !url.username &&

                    !url.password

                ) {

                    const link = element(
                        "a",
                        "Review supporting source"
                    );

                    link.href = url.href;

                    link.target = "_blank";

                    link.rel = "noopener noreferrer";

                    details.appendChild(link);
                }

            } catch {}
        }


        // Display saved outreach draft
        if (run.draft) {

            details.append(

                element("h3", "Saved draft"),

                element(
                    "p",
                    "Subject: " + run.draft.subject
                ),

                element(
                    "p",
                    "Generation: " + run.draft.method
                ),

                element(
                    "p",
                    "Draft status: " + run.draft.status
                )

            );


            const body = element("textarea");

            body.value = run.draft.body;

            body.rows = 9;

            body.readOnly = true;


            details.appendChild(body);


            if (run.draft.approvedAt) {

                details.appendChild(

                    element(

                        "p",

                        "Approved: " +

                        formatDate(run.draft.approvedAt)

                    )
                );
            }
        }


        historyList.appendChild(details);
    });
}