// SignalCraft dashboard navigation
(function () {

    const views = {

        outreach: {

            node: document.getElementById("outreachView"),

            title: "New outreach",

            description:
                "Define the prospect and your offering to start a research-backed outreach draft."

        },

        research: {

            node: document.getElementById("researchView"),

            title: "Research findings",

            description:
                "Explore the original articles and research coverage."

        },

        signals: {

            node: document.getElementById("signalsView"),

            title: "Ranked signals",

            description:
                "Compare relevance scores, evidence quality and screening decisions."

        },

        source: {

            node: document.getElementById("sourceView"),

            title: "Source review",

            description:
                "Check the supporting evidence before generating a draft."

        },

        draft: {

            node: document.getElementById("draftView"),

            title: "Outreach draft",

            description:
                "Edit, review and approve the personalised message. Nothing is sent automatically."

        },

        history: {

            node: document.getElementById("historyView"),

            title: "Past runs",

            description:
                "Inspect saved outcomes, source details and previous outreach drafts."

        }

    };


    const title =
        document.getElementById("workspaceTitle");

    const description =
        document.getElementById("workspaceDescription");

    const status =
        document.getElementById("statusMessage");

    const form =
        document.getElementById("prospectForm");


    const navButtons = [

        ...document.querySelectorAll(
            ".nav-button[data-view]"
        )

    ];


    if (

        !title ||

        !description ||

        !status ||

        !form ||

        Object.values(views).some(view => !view.node)

    ) {

        return;
    }


    // Locate sections created by app.js
    const verification =
        document.getElementById("verificationSection");

    const draft =
        document.getElementById("draftSection");

    const history =
        document.getElementById("historySection");


    // Move them into their respective views
    if (verification) {

        views.source.node.appendChild(verification);
    }


    if (draft) {

        views.draft.node.appendChild(draft);
    }


    if (history) {

        views.history.node.appendChild(history);
    }


    let activeView = "outreach";


    // Switch between dashboard pages
    function showView(key, moveFocus = true) {

        const view = views[key];


        if (!view) return;


        activeView = key;


        Object.entries(views).forEach(([name, entry]) => {

            entry.node.hidden = name !== key;

        });


        navButtons.forEach(button => {

            if (button.dataset.view === key) {

                button.setAttribute(
                    "aria-current",
                    "page"
                );

            } else {

                button.removeAttribute(
                    "aria-current"
                );
            }
        });


        title.textContent = view.title;

        description.textContent = view.description;


        if (moveFocus) {

            title.focus({
                preventScroll: true
            });

            window.scrollTo(0, 0);
        }
    }


    // Sidebar navigation
    navButtons.forEach(button => {

        button.addEventListener("click", () => {

            showView(button.dataset.view);

        });
    });


    // Navigation buttons inside empty views
    document.querySelectorAll("[data-go]").forEach(button => {

        button.addEventListener("click", () => {

            showView(button.dataset.go);

        });
    });


    const pairs = [

        ["researchEmpty", "researchSection"],

        ["signalsEmpty", "signalsSection"],

        ["sourceEmpty", "verificationSection"],

        ["draftEmpty", "draftSection"]

    ];


    // Hide empty-state cards when results are available
    function updateEmptyStates() {

        pairs.forEach(([emptyId, sectionId]) => {

            const empty =
                document.getElementById(emptyId);

            const section =
                document.getElementById(sectionId);


            if (empty) {

                empty.hidden = Boolean(
                    section && !section.hidden
                );
            }

        });
    }


    // Monitor section visibility
    const visibilityObserver = new MutationObserver(
        updateEmptyStates
    );


    pairs.forEach(([, sectionId]) => {

        const section =
            document.getElementById(sectionId);


        if (section) {

            visibilityObserver.observe(section, {

                attributes: true,

                attributeFilter: ["hidden"]

            });
        }
    });


    // Automatically open next relevant view
    let lastMessage = "";


    const statusObserver = new MutationObserver(() => {

        const message = status.textContent.trim();


        if (message === lastMessage) return;


        lastMessage = message;


        // Open source review after research completes
        if (

            activeView === "outreach" &&

            /^(Best candidate identified|No suitable outreach hook found|Research completed, but no candidate signals)/i
                .test(message)

        ) {

            showView("source");


        // Open draft after successful generation
        } else if (

            activeView === "source" &&

            /^Outreach draft ready for human review/i
                .test(message)

        ) {

            showView("draft");
        }


        updateEmptyStates();

    });


    statusObserver.observe(status, {

        childList: true,

        characterData: true,

        subtree: true

    });


    // New submissions remain in the outreach view
    form.addEventListener(

        "submit",

        () => showView("outreach", false),

        true

    );


    // Initial dashboard setup
    updateEmptyStates();

    showView("outreach", false);


})();