const prospectForm = document.getElementById("prospectForm");
const statusMessage = document.getElementById("statusMessage");
const researchSection = document.getElementById("researchSection");
const signalsSection = document.getElementById("signalsSection");

let prospectData = null;
let researchData = [];
let signalData = [];
let selectedHook = null;
let draftData = null;
let currentRun = null;


// Create workflow sections
const verificationSection = createSection("verificationSection");
const draftSection = createSection("draftSection");
const historySection = createSection("historySection");

historySection.hidden = false;


// Initialize local history
const historyReady = import("./history.js").then(module => {

    module.initializeHistory(historySection);

    return module;

}).catch(error => {

    console.warn("History module unavailable:", error);

    historySection.replaceChildren(

        createHeading("h2", "Past Runs Dashboard"),

        createParagraph(
            "Local history unavailable. The outreach workflow can still run."
        )
    );

    return null;
});


// Create a unique run
function startRun(prospect) {

    const now = new Date().toISOString();

    currentRun = {

        id: crypto.randomUUID?.() ||
            Date.now() + "-" + Math.random().toString(36).slice(2),

        startedAt: now,

        updatedAt: now,

        prospectName: prospect.prospectName,

        companyName: prospect.companyName,

        designation: prospect.designation,

        productDescription: prospect.productDescription,

        articleCount: 0,

        signalCount: 0,

        researchNotes: [],

        hook: null,

        draft: null

    };

    recordRun("Research started", {

        message: "Researching company and prospect."

    });
}


// Update the current run
function recordRun(status, changes = {}) {

    if (!currentRun) return;


    currentRun = {

        ...currentRun,

        ...changes,

        status,

        updatedAt: new Date().toISOString()

    };


    const snapshot = structuredClone(currentRun);


    historyReady

        .then(module => module?.saveRun(snapshot))

        .catch(error =>

            console.warn("History save failed:", error)

        );
}


// Prepare selected hook for database storage
function snapshotHook(hook) {

    if (!hook) return null;


    return {

        evidence: hook.evidence,

        scope: hook.scope,

        totalScore: hook.totalScore,

        source: hook.source,

        sourceUrl: hook.sourceUrl,

        reviewedFact: hook.reviewedFact || null,

        reviewedAt: hook.reviewedAt || null,

        reviewerAccepted: Boolean(hook.reviewerAccepted)

    };
}


// Main workflow
prospectForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    resetWorkflow();


    const prospectName =
        document.getElementById("prospectName").value.trim();

    const companyName =
        document.getElementById("companyName").value.trim();

    const designation =
        document.getElementById("designation").value.trim();

    const linkedinUrl =
        document.getElementById("linkedinUrl").value.trim();

    const productDescription =
        document.getElementById("productDescription").value.trim();


    // Validate required inputs
    if (!prospectName || !companyName || !productDescription) {

        showStatus(
            "Please fill in all mandatory fields.",
            "error"
        );

        return;
    }


    if (linkedinUrl && !isValidLinkedInUrl(linkedinUrl)) {

        showStatus(
            "Please enter a valid LinkedIn profile URL.",
            "error"
        );

        return;
    }


    prospectData = {

        prospectName,

        companyName,

        designation,

        linkedinUrl,

        productDescription

    };


    setFormDisabled(true);

    startRun(prospectData);


    const researchNotes = [];

    let companyArticles = [];

    let personArticles = [];

    let successfulSearches = 0;

    let failureStatus = "Research failed";


    try {

        // Stage 1: Company research
        showStatus(
            "Stage 1: Researching company news...",
            "loading"
        );


        try {

            const result = await researchCompany(
                prospectData.companyName
            );


            companyArticles = result.articles;

            successfulSearches++;


            researchNotes.push(
                "Company search: " + result.provider + "."
            );


            if (result.warning) {

                researchNotes.push(result.warning);
            }


        } catch (error) {

            researchNotes.push(
                "Company research failed: " + error.message
            );
        }


        // Stage 2: Prospect research
        showStatus(
            "Stage 2: Researching the specific prospect...",
            "loading"
        );


        try {

            const result = await researchPerson(

                prospectData.companyName,

                prospectData.prospectName

            );


            personArticles = result.articles;

            successfulSearches++;


            researchNotes.push(
                "Prospect search: " + result.provider + "."
            );


            if (result.warning) {

                researchNotes.push(result.warning);
            }


        } catch (error) {

            researchNotes.push(
                "Prospect research failed: " + error.message
            );
        }


        if (successfulSearches === 0) {

            throw new Error(
                "Both research searches failed. Please try again later."
            );
        }


        // Stage 3: Combine research
        showStatus(
            "Stage 3: Organizing research findings...",
            "loading"
        );


        researchData = removeDuplicates([

            ...companyArticles,

            ...personArticles

        ]);


        const directMentions = researchData.filter(article =>

            containsPhrase(
                article.title,
                prospectData.prospectName
            )

            &&

            containsPhrase(
                article.title,
                prospectData.companyName
            )

        );


        if (directMentions.length === 0) {

            researchNotes.push(

                "No explicit person-and-company headline match found. " +

                "Prospect identity remains unverified."

            );

        } else {

            researchNotes.push(

                directMentions.length +

                " headline(s) mention both the person and company. " +

                "Identity still requires verification."

            );
        }


        displayResearchResults(

            researchData,

            companyArticles.length,

            personArticles.length,

            researchNotes

        );


        recordRun("Analysing signals", {

            articleCount: researchData.length,

            researchNotes: [...researchNotes],

            message:
                "Research collected. Evaluating candidate business signals."

        });


        // Stage 4: Signal extraction
        failureStatus = "Workflow failed";

        showStatus(
            "Stage 4: Extracting business signals...",
            "loading"
        );


        const candidateSignals = extractSignals(

            researchData,

            prospectData

        );


        if (candidateSignals.length === 0) {

            displaySignals([], "Not required", "");

            displayVerification(null, []);


            const message =
                "Research completed, but no candidate signals were identified.";


            showStatus(message, "error");


            recordRun(

                researchData.length === 0

                    ? "No research results"

                    : "No candidate signals",

                {

                    signalCount: 0,

                    message

                }

            );


            return;
        }


        recordRun("Analysing signals", {

            signalCount: candidateSignals.length

        });


        // Stage 5: AI ranking
        const rankingResult = await rankSignals(

            candidateSignals,

            prospectData

        );


        // Stage 6: Evidence screening
        showStatus(
            "Stage 6: Screening evidence and selecting the best hook...",
            "loading"
        );


        const { verifyAndSelectHook } = await import(
            "./verification.js"
        );


        const verificationResult = verifyAndSelectHook(

            rankingResult.signals,

            prospectData

        );


        signalData = verificationResult.signals;


        displaySignals(

            signalData,

            rankingResult.method,

            rankingResult.warning

        );


        displayVerification(

            verificationResult.recommendedHook,

            signalData

        );


        const partialResearch =

            successfulSearches < 2 ||

            researchNotes.some(note =>
                /unavailable|fallback|failed/i.test(note)
            );


        let finalMessage =

            verificationResult.recommendedHook

                ? "Best candidate identified. Review its supporting source."

                : "No suitable outreach hook found.";


        if (partialResearch) {

            finalMessage +=
                " Research coverage may be limited.";
        }


        if (rankingResult.warning) {

            finalMessage +=
                " AI ranking fallback was used.";
        }


        showStatus(

            finalMessage,

            verificationResult.recommendedHook

                ? "loading"

                : "error"

        );


        // Save the screening outcome
        recordRun(

            verificationResult.recommendedHook

                ? "Awaiting source review"

                : "No suitable hook",

            {

                signalCount: signalData.length,

                hook: snapshotHook(
                    verificationResult.recommendedHook
                ),

                message: finalMessage

            }
        );


    } catch (error) {

        console.error("Workflow error:", error);

        showStatus(error.message, "error");


        recordRun(failureStatus, {

            researchNotes: [...researchNotes],

            message: error.message

        });


    } finally {

        setFormDisabled(false);
    }
});


// Display research findings
function displayResearchResults(
    articles,
    companyCount,
    personCount,
    notes
) {

    const results =
        document.getElementById("researchResults");

    const summary =
        document.getElementById("researchSummary");

    const notesElement =
        document.getElementById("researchNotes");


    results.replaceChildren();


    summary.textContent =

        `Company results: ${companyCount} | ` +

        `Prospect search results: ${personCount} | ` +

        `Unique articles: ${articles.length}`;


    notesElement.textContent = notes.join(" ");

    researchSection.hidden = false;


    articles.forEach(article => {

        const card = createArticleCard();


        card.append(

            createHeading("h3", article.title),

            createParagraph(

                `Source: ${article.source} | ` +

                `Provider: ${article.researchProvider}`

            ),

            createParagraph(
                `Research type: ${article.queryType}`
            ),

            createSourceLink(
                article.url,
                "Read original article"
            )

        );


        results.appendChild(card);
    });
}


// Display ranked business signals
function displaySignals(signals, method, warning) {

    const results =
        document.getElementById("signalsResults");

    const summary =
        document.getElementById("signalsSummary");


    results.replaceChildren();

    signalsSection.hidden = false;


    signalsSection.querySelector("h2").textContent =
        "Ranked Business Signals";


    signalsSection.querySelector(".description").textContent =

        "Scores include a source-evidence proxy. " +

        "Headline-level screening does not establish factual verification.";


    summary.textContent =

        `Identified ${signals.length} candidate signal(s). ` +

        `Ranking method: ${method}.`;


    if (warning) {

        const warningElement = createParagraph(warning);

        warningElement.className = "loading";

        results.appendChild(warningElement);
    }


    if (!signals.length) {

        results.appendChild(

            createParagraph(
                "No candidate business signals were identified."
            )
        );

        return;
    }


    signals.forEach((signal, index) => {

        const card = createArticleCard();


        const score = createHeading(

            "h2",

            `${signal.totalScore.toFixed(1)} / 100`

        );

        score.style.color = "#4338ca";


        const track = document.createElement("div");

        track.style.backgroundColor = "#e2e8f0";

        track.style.height = "8px";

        track.style.borderRadius = "6px";

        track.style.overflow = "hidden";


        const bar = document.createElement("div");

        bar.style.width = `${signal.totalScore}%`;

        bar.style.height = "100%";

        bar.style.backgroundColor =

            signal.eligible ? "#16a34a" : "#6366f1";


        track.appendChild(bar);


        card.append(

            createHeading(

                "h3",

                `Rank ${index + 1}: ${signal.categories.join(" / ")}`

            ),

            score,

            track,

            createParagraph(
                `Evidence: ${signal.evidence}`
            ),

            createParagraph(
                `Signal type: ${signal.signalKind}`
            ),

            createParagraph(
                `Scope: ${signal.scope}`
            ),

            createParagraph(

                "Product relevance (35%): " +

                formatScore(signal.scores.product)

            ),

            createParagraph(

                "Role relevance (30%): " +

                formatScore(signal.scores.role)

            ),

            createParagraph(

                "Source-evidence proxy (20%): " +

                formatScore(signal.scores.credibility)

            ),

            createParagraph(

                "Recency (15%): " +

                formatScore(signal.scores.recency) +

                " — " +

                (signal.dateType || "Date unavailable")

            ),

            createParagraph(
                `Evidence status: ${signal.evidenceStatus}`
            ),

            createParagraph(
                `Decision: ${signal.recommendation}`
            ),

            createParagraph(
                `Status: ${signal.verificationStatus}`
            ),

            createParagraph(
                `Source: ${signal.source}`
            ),

            createSourceLink(
                signal.sourceUrl,
                "View supporting source"
            )
        );


        if (signal.rejectionReasons.length) {

            card.appendChild(

                createParagraph(

                    "Reasons: " +

                    signal.rejectionReasons.join(" ")

                )
            );
        }


        signal.supportingSources.forEach(source => {

            card.append(

                createParagraph(
                    "Similar reporting: " + source.title
                ),

                createSourceLink(
                    source.url,
                    "View additional report"
                )
            );
        });


        signal.conflicts.forEach(source => {

            const conflict = createParagraph(
                "Potential conflict: " + source.title
            );

            conflict.className = "error";


            card.append(

                conflict,

                createSourceLink(

                    source.url,

                    "Review potentially conflicting report"

                )
            );
        });


        results.appendChild(card);
    });
}


// Display best outreach hook
function displayVerification(recommendedHook, signals) {

    verificationSection.hidden = false;

    verificationSection.replaceChildren(

        createHeading(
            "h2",
            "Best Outreach Hook"
        )

    );


    if (!recommendedHook) {

        const message = createParagraph(
            "No suitable outreach hook found."
        );

        message.className = "error";


        verificationSection.append(

            message,

            createParagraph(

                signals.length === 0

                    ? "No candidate signals were available."

                    : "All candidates failed one or more evidence or relevance requirements."

            ),

            createParagraph(
                "SignalCraft will not force an unsupported personalised message."
            )

        );

        return;
    }


    const card = createArticleCard();


    card.append(

        createHeading(
            "h3",
            "Recommended candidate"
        ),

        createHeading(

            "h2",

            `${recommendedHook.totalScore.toFixed(1)} / 100`

        ),

        createParagraph(
            "Reported event: " + recommendedHook.evidence
        ),

        createParagraph(
            "Category: " + recommendedHook.categories.join(" / ")
        ),

        createParagraph(
            "Evidence status: " + recommendedHook.evidenceStatus
        ),

        createParagraph(
            "Selected because it is the highest-scoring candidate that meets the eligibility requirements."
        ),

        createSourceLink(

            recommendedHook.sourceUrl,

            "Open original source"

        )
    );


    recommendedHook.supportingSources.forEach(source => {

        card.append(

            createParagraph(
                "Additional report: " + source.title
            ),

            createSourceLink(
                source.url,
                "Open additional report"
            )

        );
    });


    const factLabel = document.createElement("label");

    factLabel.htmlFor = "reviewedFact";

    factLabel.textContent = "Source-backed event summary";

    factLabel.style.display = "block";

    factLabel.style.marginTop = "24px";


    const factInput = document.createElement("textarea");

    factInput.id = "reviewedFact";

    factInput.rows = 3;

    factInput.maxLength = 300;


    factInput.value = recommendedHook.evidence.replace(

        /^[^|]{1,40}\|\s*/,

        ""

    );


    const instruction = createParagraph(

        "Open the source and check this summary. " +

        "Edit it into one accurate factual sentence if necessary."

    );


    const reviewLabel = document.createElement("label");

    reviewLabel.style.display = "flex";

    reviewLabel.style.alignItems = "flex-start";

    reviewLabel.style.gap = "10px";

    reviewLabel.style.marginTop = "18px";


    const reviewCheckbox = document.createElement("input");

    reviewCheckbox.type = "checkbox";

    reviewCheckbox.style.width = "auto";


    reviewLabel.append(

        reviewCheckbox,

        document.createTextNode(

            "I have reviewed the source and confirmed that " +

            "the event summary and prospect context are suitable for outreach."

        )
    );


    const confirmButton = document.createElement("button");

    confirmButton.type = "button";

    confirmButton.textContent =
        "Confirm Hook & Generate Draft";

    confirmButton.disabled = true;

    confirmButton.style.marginTop = "12px";


    const localStatus = document.createElement("p");


    function updateConfirmButton() {

        confirmButton.disabled =

            !reviewCheckbox.checked ||

            factInput.value.trim().length < 10;
    }


    reviewCheckbox.addEventListener(

        "change",

        updateConfirmButton

    );


    factInput.addEventListener("input", function () {

        reviewCheckbox.checked = false;

        updateConfirmButton();
    });


    confirmButton.addEventListener("click", async function () {

        if (

            !reviewCheckbox.checked ||

            factInput.value.trim().length < 10

        ) {

            return;
        }


        selectedHook = {

            ...recommendedHook,

            reviewedFact: factInput.value.trim(),

            verificationStatus: "Accepted by human reviewer",

            reviewerAccepted: true,

            reviewedAt: new Date().toISOString()

        };


        factInput.disabled = true;

        reviewCheckbox.disabled = true;

        confirmButton.disabled = true;


        setFormDisabled(true);


        draftData = null;

        draftSection.hidden = true;

        draftSection.replaceChildren();


        // Save accepted source review
        recordRun("Generating draft", {

            hook: snapshotHook(selectedHook),

            draft: null,

            message:
                "Source reviewed. Generating outreach draft."

        });


        try {

            const { generateOutreachDraft } = await import(
                "./outreach.js"
            );


            draftData = await generateOutreachDraft(

                prospectData,

                selectedHook,

                function (message) {

                    showStatus(
                        message,
                        "loading"
                    );

                    localStatus.textContent = message;

                    localStatus.className = "loading";
                }
            );


            displayDraft(draftData);


            localStatus.textContent =
                "Hook accepted and outreach draft generated.";

            localStatus.className = "success";


            showStatus(

                "Outreach draft ready for human review. Nothing has been sent.",

                "success"

            );


            // Save generated draft
            recordRun("Awaiting final review", {

                draft: structuredClone(draftData),

                message:
                    "Outreach draft generated. Human approval required."

            });


        } catch (error) {

            console.error("Draft generation error:", error);


            selectedHook = null;

            draftData = null;


            localStatus.textContent = error.message;

            localStatus.className = "error";


            showStatus(error.message, "error");


            recordRun("Draft generation failed", {

                draft: null,

                message: error.message

            });


            factInput.disabled = false;

            reviewCheckbox.disabled = false;

            confirmButton.disabled = false;


        } finally {

            setFormDisabled(false);
        }
    });


    card.append(

        factLabel,

        factInput,

        instruction,

        reviewLabel,

        confirmButton,

        localStatus

    );


    verificationSection.appendChild(card);
}


// Stage 8: Final human review
function displayDraft(draft) {

    draftSection.hidden = false;

    draftSection.replaceChildren();


    const status = createParagraph(
        "Awaiting human review — not sent."
    );

    status.className = "loading";


    const card = createArticleCard();


    // Editable subject
    const subjectLabel = document.createElement("label");

    subjectLabel.htmlFor = "draftSubject";

    subjectLabel.textContent = "Subject";


    const subjectInput = document.createElement("input");

    subjectInput.id = "draftSubject";

    subjectInput.maxLength = 150;

    subjectInput.value = draft.subject;


    // Editable message
    const bodyLabel = document.createElement("label");

    bodyLabel.htmlFor = "draftBody";

    bodyLabel.textContent = "Outreach message";

    bodyLabel.style.display = "block";

    bodyLabel.style.marginTop = "18px";


    const bodyInput = document.createElement("textarea");

    bodyInput.id = "draftBody";

    bodyInput.rows = 12;

    bodyInput.maxLength = 4000;

    bodyInput.value = draft.body;


    // Human review checkbox
    const reviewLabel = document.createElement("label");

    reviewLabel.style.display = "flex";

    reviewLabel.style.alignItems = "flex-start";

    reviewLabel.style.gap = "10px";

    reviewLabel.style.marginTop = "18px";


    const reviewCheckbox = document.createElement("input");

    reviewCheckbox.type = "checkbox";

    reviewCheckbox.style.width = "auto";


    reviewLabel.append(

        reviewCheckbox,

        document.createTextNode(

            "I have reviewed the subject, message, " +

            "source-backed facts and product claims. " +

            "This draft is ready to use."

        )

    );


    const approveButton = document.createElement("button");

    approveButton.type = "button";

    approveButton.textContent = "Approve Draft";

    approveButton.style.marginTop = "12px";


    const copyButton = document.createElement("button");

    copyButton.type = "button";

    copyButton.textContent = "Copy Approved Draft";

    copyButton.style.marginTop = "12px";


    const reviewMessage = createParagraph("");

    reviewMessage.setAttribute("aria-live", "polite");


    // Validate draft
    function validationError() {

        if (

            !subjectInput.value.trim() ||

            !bodyInput.value.trim()

        ) {

            return "Subject and message cannot be empty.";
        }


        if (/\[your name\]/i.test(bodyInput.value)) {

            return "Replace [Your name] with your signature, or remove the sign-off.";
        }


        return "";
    }


    // Control buttons
    function syncControls() {

        const error = validationError();

        const approved =
            draft.status === "Approved by human reviewer";


        approveButton.disabled =

            approved ||

            !reviewCheckbox.checked ||

            !!error;


        copyButton.disabled =

            !approved ||

            subjectInput.value.trim() !== draft.subject ||

            bodyInput.value.trim() !== draft.body;


        if (!approved) {

            reviewMessage.textContent = error;
        }
    }


    // Editing revokes approval
    function invalidateApproval() {

        draft.subject = subjectInput.value.trim();

        draft.body = bodyInput.value.trim();

        draft.status = "Awaiting human review";

        draft.approvedAt = null;


        reviewCheckbox.checked = false;


        status.textContent =
            "Draft edited — human review required. Not sent.";

        status.className = "loading";


        reviewMessage.className = "";


        showStatus(

            "Draft edited. Please review and approve again.",

            "loading"

        );


        // Store edited draft and revoke saved approval
        recordRun("Awaiting final review", {

            draft: structuredClone(draft),

            message:
                "Draft edited; approval requires a fresh human review."

        });


        syncControls();
    }


    subjectInput.addEventListener(

        "input",

        invalidateApproval

    );


    bodyInput.addEventListener(

        "input",

        invalidateApproval

    );


    reviewCheckbox.addEventListener(

        "change",

        syncControls

    );


    // Approve and save draft
    approveButton.addEventListener("click", function () {

        if (

            !reviewCheckbox.checked ||

            validationError()

        ) {

            return;
        }


        draft.subject = subjectInput.value.trim();

        draft.body = bodyInput.value.trim();

        draft.status = "Approved by human reviewer";

        draft.approvedAt = new Date().toISOString();


        status.textContent =
            "Approved by human reviewer — not sent.";

        status.className = "success";


        reviewMessage.textContent =
            "Approved. You can now copy the draft.";

        reviewMessage.className = "success";


        showStatus(

            "Draft approved. Nothing has been sent.",

            "success"

        );


        // Store final approved draft
        recordRun("Approved", {

            draft: structuredClone(draft),

            message:
                "Draft approved by human reviewer. Nothing has been sent."

        });


        syncControls();
    });


    // Copy approved draft
    copyButton.addEventListener("click", async function () {

        if (

            copyButton.disabled ||

            draft.status !== "Approved by human reviewer"

        ) {

            return;
        }


        const approvedAt = draft.approvedAt;


        try {

            await navigator.clipboard.writeText(

                "Subject: " +

                draft.subject +

                "\n\n" +

                draft.body

            );


            if (

                draft.approvedAt !== approvedAt ||

                !draftSection.contains(card)

            ) {

                return;
            }


            reviewMessage.textContent =
                "Approved draft copied. Nothing has been sent.";

            reviewMessage.className = "success";


        } catch (error) {

            if (

                draft.approvedAt !== approvedAt ||

                !draftSection.contains(card)

            ) {

                return;
            }


            reviewMessage.textContent =

                "Clipboard unavailable. Select and copy " +

                "the approved subject and message manually.";

            reviewMessage.className = "error";
        }
    });


    card.append(

        subjectLabel,

        subjectInput,

        bodyLabel,

        bodyInput,

        createParagraph(
            "Edit the draft if needed and replace the signature placeholder before approving."
        ),

        createParagraph(
            "Conversation angle: " + draft.angle
        ),

        createParagraph(
            "Generation method: " + draft.method
        ),

        createParagraph(
            "Selected hook score: " + draft.hookScore + "/100"
        ),

        createParagraph(
            "Evidence source: " + draft.source
        ),

        createSourceLink(
            draft.sourceUrl,
            "Review supporting evidence"
        )
    );


    if (draft.warning) {

        const warning = createParagraph(draft.warning);

        warning.className = "loading";

        card.appendChild(warning);
    }


    card.append(

        reviewLabel,

        approveButton,

        copyButton,

        reviewMessage

    );


    draftSection.append(

        createHeading(
            "h2",
            "Personalised Outreach Draft"
        ),

        status,

        card

    );


    syncControls();
}


// LinkedIn validation
function isValidLinkedInUrl(url) {

    try {

        const parsedUrl = new URL(url);

        const hostname = parsedUrl.hostname.toLowerCase();


        return (

            (
                parsedUrl.protocol === "https:" ||

                parsedUrl.protocol === "http:"
            )

            &&

            (
                hostname === "linkedin.com" ||

                hostname.endsWith(".linkedin.com")
            )

            &&

            parsedUrl.pathname.startsWith("/in/")

            &&

            parsedUrl.pathname.split("/").filter(Boolean).length >= 2

            &&

            !parsedUrl.username

            &&

            !parsedUrl.password

        );

    } catch {

        return false;
    }
}


// Disable or enable form
function setFormDisabled(disabled) {

    prospectForm.querySelectorAll(

        "input, textarea, button"

    ).forEach(control => {

        control.disabled = disabled;
    });
}


// Create workflow section
function createSection(id) {

    const section = document.createElement("section");

    section.id = id;

    section.className = "form-card research-card";

    section.hidden = true;


    document.querySelector("main").appendChild(section);


    return section;
}


// Create article card
function createArticleCard() {

    const card = document.createElement("div");

    card.className = "article-card";

    return card;
}


// Display status
function showStatus(message, type) {

    statusMessage.textContent = message;

    statusMessage.className = type;
}


// Format signal score
function formatScore(value) {

    return value === null || value === undefined

        ? "Not assessed"

        : value.toFixed(1) + "/10";
}


// Create paragraph
function createParagraph(text) {

    const paragraph = document.createElement("p");

    paragraph.textContent = text;

    return paragraph;
}


// Create heading
function createHeading(tag, text) {

    const heading = document.createElement(tag);

    heading.textContent = text;

    return heading;
}


// Create source link
function createSourceLink(url, text) {

    const link = document.createElement("a");

    link.href = url;

    link.target = "_blank";

    link.rel = "noopener noreferrer";

    link.textContent = text;

    return link;
}


// Reset current workflow
function resetWorkflow() {

    prospectData = null;

    researchData = [];

    signalData = [];

    selectedHook = null;

    draftData = null;


    // Previous run remains in the local database
    currentRun = null;


    statusMessage.textContent = "";

    statusMessage.className = "";


    researchSection.hidden = true;

    signalsSection.hidden = true;

    verificationSection.hidden = true;

    draftSection.hidden = true;


    verificationSection.replaceChildren();

    draftSection.replaceChildren();
}


// Reset current workflow when prospect input changes
prospectForm.addEventListener(
    "input",
    resetWorkflow
);