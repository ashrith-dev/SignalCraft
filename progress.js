// SignalCraft visual workflow tracker
(function () {

    const names = [

        "Company research",

        "Prospect research",

        "Organize research",

        "Extract business signals",

        "AI relevance ranking",

        "Evidence screening & hook selection",

        "Outreach draft generation",

        "Final human review"

    ];


    const form =
        document.getElementById("prospectForm");

    const status =
        document.getElementById("statusMessage");

    const list =
        document.getElementById("workflowSteps");

    const state =
        document.getElementById("workflowState");

    const count =
        document.getElementById("workflowCount");

    const percent =
        document.getElementById("workflowPercent");

    const bar =
        document.getElementById("workflowBar");


    // Check that all required elements exist
    if (

        !form ||

        !status ||

        !list ||

        !state ||

        !count ||

        !percent ||

        !bar

    ) {

        return;
    }


    let activeStage = 0;


    // Create the eight visual workflow stages
    const stepNodes = names.map((name, index) => {

        const row = document.createElement("li");

        row.className = "workflow-step";


        const icon = document.createElement("span");

        icon.className = "step-icon";

        icon.setAttribute("aria-hidden", "true");


        const text = document.createElement("div");

        text.className = "step-text";


        const title = document.createElement("span");

        title.className = "step-name";

        title.textContent = (index + 1) + ". " + name;


        const label = document.createElement("span");

        label.className = "step-status";


        text.append(title, label);

        row.append(icon, text);

        list.appendChild(row);


        return {

            row,

            icon,

            label

        };
    });


    // Workflow state labels
    const labels = {

        pending: "Pending",

        running: "In progress",

        complete: "Finished",

        waiting: "Awaiting human review",

        stopped: "Stopped",

        skipped: "Not reached"

    };


    // Update an individual stage
    function setStep(index, stepState) {

        const step = stepNodes[index];

        step.row.dataset.state = stepState;

        step.label.textContent = labels[stepState];


        step.icon.textContent =

            stepState === "complete" ? "✓"

            : stepState === "running" ? "●"

            : stepState === "waiting" ? "!"

            : stepState === "stopped" ? "×"

            : "○";


        if (

            stepState === "running" ||

            stepState === "waiting"

        ) {

            step.row.setAttribute(
                "aria-current",
                "step"
            );

        } else {

            step.row.removeAttribute(
                "aria-current"
            );
        }
    }


    // Update overall progress
    function updateOverall(
        text,
        overallState,
        finished
    ) {

        state.textContent = text;

        state.dataset.state = overallState;


        count.textContent =

            finished +

            " of " +

            names.length +

            " stages finished";


        percent.textContent =

            Number(

                (
                    finished / names.length * 100
                ).toFixed(1)

            ) + "%";


        bar.value = finished;
    }


    // Reset to initial state
    function reset(text = "Ready to start") {

        activeStage = 0;


        names.forEach((_, i) =>

            setStep(i, "pending")

        );


        updateOverall(

            text,

            "pending",

            0

        );
    }


    // Display an active stage
    function showStage(
        stage,
        stepState,
        overallText
    ) {

        activeStage = stage;


        names.forEach((_, i) => {

            const number = i + 1;


            if (number < stage) {

                setStep(i, "complete");

            } else if (number === stage) {

                setStep(i, stepState);

            } else {

                setStep(

                    i,

                    stepState === "stopped"

                        ? "skipped"

                        : "pending"

                );
            }
        });


        updateOverall(

            overallText,

            stepState,

            stage - 1

        );
    }


    // Final approved workflow
    function finish() {

        activeStage = names.length;


        names.forEach((_, i) =>

            setStep(i, "complete")

        );


        updateOverall(

            "Approved — not sent",

            "complete",

            names.length

        );
    }


    // Handle complete research failure
    function bothResearchSearchesFailed() {

        activeStage = 2;


        names.forEach((_, i) =>

            setStep(

                i,

                i < 2

                    ? "stopped"

                    : "skipped"

            )

        );


        updateOverall(

            "Stopped — research failed",

            "stopped",

            0

        );
    }


    // Extract stage number from actual status message
    function stageFromMessage(message) {

        const match = message.match(
            /^Stage\s+([1-8]):/i
        );


        return match

            ? Number(match[1])

            : 0;
    }


    // Interpret actual workflow status
    function applyStatus(message, type) {

        if (!message) {

            reset();

            return;
        }


        // Invalid prospect input
        if (

            /^Please (fill in|enter a valid)/i.test(message)

        ) {

            reset("Input needs correction");

            return;
        }


        // Active workflow stage
        const stage = stageFromMessage(message);


        if (stage) {

            showStage(

                stage,

                "running",

                "Running"

            );

            return;
        }


        // Research failure
        if (

            /^Both research searches failed/i.test(message)

        ) {

            bothResearchSearchesFailed();

            return;
        }


        // Insufficient business signals
        if (

            /^Research completed, but no candidate signals/i.test(message)

        ) {

            showStage(

                4,

                "stopped",

                "Stopped — no candidate signals"

            );

            return;
        }


        // No suitable outreach hook
        if (

            /^No suitable outreach hook found/i.test(message)

        ) {

            showStage(

                6,

                "stopped",

                "Stopped — no suitable hook"

            );

            return;
        }


        // Human source review
        if (

            /^Best candidate identified/i.test(message)

        ) {

            showStage(

                6,

                "waiting",

                "Source review required"

            );

            return;
        }


        // Human draft review
        if (

            /^Outreach draft ready for human review|^Draft edited\./i
                .test(message)

        ) {

            showStage(

                8,

                "waiting",

                "Final review required"

            );

            return;
        }


        // Approved draft
        if (/^Draft approved\./i.test(message)) {

            finish();

            return;
        }


        // Other workflow errors
        if (type === "error") {

            if (activeStage) {

                showStage(

                    activeStage,

                    "stopped",

                    "Stopped — error"

                );

            } else {

                reset("Workflow could not start");
            }
        }
    }


    // Reset tracker for a new workflow
    form.addEventListener(

        "submit",

        () => reset(),

        true

    );


    // Reset when prospect inputs change
    form.addEventListener(

        "input",

        () => reset()

    );


    // Observe actual changes from app.js
    const observer = new MutationObserver(records => {


        for (const record of records) {

            if (record.type === "childList") {

                const previous = [...record.removedNodes]

                    .map(node => node.textContent || "")

                    .join("")

                    .trim();


                const stage = stageFromMessage(previous);


                if (stage) {

                    activeStage = stage;
                }
            }
        }


        applyStatus(

            status.textContent.trim(),

            status.className

        );
    });


    // Monitor text and status changes
    observer.observe(status, {

        childList: true,

        characterData: true,

        subtree: true,

        attributes: true,

        attributeFilter: ["class"]

    });


    // Initial state
    reset();


    applyStatus(

        status.textContent.trim(),

        status.className

    );

})();