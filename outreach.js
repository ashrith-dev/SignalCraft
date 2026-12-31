let generatorPromise = null;


// Product topics and related business events
const PRODUCT_TOPICS = [

    {
        product: /\b(competitive intelligence|competitor benchmarking|competitive analysis|market research|market intelligence)\b/gi,

        event: /\b(competition|competitors?|competitive|market|rivalry)\b/i
    },

    {
        product: /\b(cloud infrastructure|cloud computing|data cent(?:er|re)s?(?: optimization)?|gpu computing|ai deployment|infrastructure|cloud|compute)\b/gi,

        event: /\b(cloud|infrastructure|data cent(?:er|re)s?|gpu|computing|deployment)\b/i
    },

    {
        product: /\b(recruitment|talent acquisition|workforce management|employee productivity|hiring)\b/gi,

        event: /\b(hiring|hires|recruitment|workforce|jobs|talent)\b/i
    },

    {
        product: /\b(workflow automation|process automation|operational efficiency|automation|process improvement)\b/gi,

        event: /\b(automation|operations|efficiency|workflow|scaling)\b/i
    },

    {
        product: /\b(customer acquisition|sales enablement|sales automation|marketing|crm|customer support)\b/gi,

        event: /\b(customers?|sales|marketing|launch|launches|expands|market)\b/i
    },

    {
        product: /\b(financial reporting|budgeting|cost optimization|financial planning|accounting)\b/gi,

        event: /\b(funding|investment|invests|cost|budget|finance)\b/i
    }
];


// Load the free browser-based AI model
async function loadGenerator() {

    if (!generatorPromise) {

        generatorPromise = (async () => {

            const { pipeline, env } = await import(
                "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1"
            );

            env.allowLocalModels = false;

            return pipeline(
                "text2text-generation",
                "Xenova/flan-t5-small",
                {
                    device: "wasm",
                    dtype: "q8"
                }
            );

        })();
    }

    try {

        return await generatorPromise;

    } catch (error) {

        generatorPromise = null;

        throw error;
    }
}


// Identify conversation topics from the actual offering
function getConversationAngles(product, fact) {

    const matches = PRODUCT_TOPICS.flatMap(rule =>

        [...product.matchAll(rule.product)].map(match => ({

            topic: match[0],

            relevant: rule.event.test(fact)

        }))
    );


    // Prioritize topics related to the reviewed event
    matches.sort((a, b) =>
        Number(b.relevant) - Number(a.relevant)
    );


    const unique = [...new Set(

        matches.map(item =>
            item.topic.toLowerCase()
        )

    )];


    if (unique.length > 0) {

        const related = matches

            .filter(item => item.relevant)

            .map(item => item.topic.toLowerCase());


        return [

            ...new Set(
                related.length ? related : unique
            )

        ].slice(0, 3);
    }


    // Product-based fallback for unfamiliar offerings
    const concise = product
        .split(/[,;\n]/)[0]
        .trim();


    return [

        concise.length <= 85

            ? concise

            : "the offering described above"

    ];
}


// Clean text
function cleanSentence(text) {

    return String(text || "")

        .replace(/\s+/g, " ")

        .trim()

        .replace(/[.!?]+$/, "");
}


// Limit subject length
function clipText(text, limit) {

    if (text.length <= limit) {

        return text;
    }

    const shortened = text.slice(0, limit - 1);

    const lastSpace = shortened.lastIndexOf(" ");

    return (

        lastSpace > 0

            ? shortened.slice(0, lastSpace)

            : shortened

    ) + "…";
}


// Prevent indefinite model loading
async function withTimeout(promise, duration) {

    let timeout;

    try {

        return await Promise.race([

            promise,

            new Promise((resolve, reject) => {

                timeout = setTimeout(() => {

                    reject(
                        new Error("AI operation timed out.")
                    );

                }, duration);

            })

        ]);

    } finally {

        clearTimeout(timeout);
    }
}


// Generate personalised outreach
export async function generateOutreachDraft(
    prospect,
    hook,
    onProgress
) {

    // Require human-reviewed evidence
    if (!hook || !hook.reviewerAccepted) {

        throw new Error(
            "A reviewed outreach hook is required."
        );
    }


    const fact = cleanSentence(hook.reviewedFact);

    const product = cleanSentence(
        prospect.productDescription
    );

    const firstName = String(
        prospect.prospectName || ""
    )

        .trim()

        .split(/\s+/)[0];

    const company = cleanSentence(
        prospect.companyName
    );


    if (fact.length < 10) {

        throw new Error(
            "A source-backed event summary is required."
        );
    }


    if (!product || !firstName || !company) {

        throw new Error(
            "Prospect and offering information is incomplete."
        );
    }


    // Generate grounded topic candidates
    const options = getConversationAngles(
        product,
        fact
    );

    let angle = options[0];

    let method = "Grounded product-aware composition";

    let warning = "";


    // Use AI to select between grounded topics
    if (options.length > 1) {

        try {

            onProgress?.(
                "Stage 7: Loading the text generation model..."
            );

            const generator = await withTimeout(
                loadGenerator(),
                180000
            );


            onProgress?.(
                "Stage 7: Selecting the most relevant conversation topic..."
            );


            const prompt = [

                "Choose the business topic most relevant to the reported event.",

                "Reported event: " + fact,

                "Offering: " + product,

                "Choose only one numbered option:",

                ...options.map((option, index) =>
                    (index + 1) + ". " + option
                ),

                "Return only the option number."

            ].join("\n");


            const output = await withTimeout(

                generator(prompt, {

                    max_new_tokens: 12,

                    do_sample: false

                }),

                60000

            );


            const answer = cleanSentence(
                output?.[0]?.generated_text
            ).toLowerCase();


            const number = answer.match(
                /^(?:option\s+)?([1-3])$/
            );


            const chosen = number

                ? options[Number(number[1]) - 1]

                : options.find(option =>
                    option.toLowerCase() === answer
                );


            if (chosen) {

                angle = chosen;

                method =
                    "FLAN-T5 topic selection + grounded composition";

            } else {

                warning =
                    "The AI topic was not valid. " +
                    "The product-aware fallback was used.";

                method = "Product-aware fallback";
            }


        } catch (error) {

            console.warn(
                "Text generation unavailable:",
                error
            );

            warning =
                "Topic-selection AI unavailable. " +
                "The product-aware fallback was used.";

            method = "Product-aware fallback";
        }
    }


    onProgress?.(
        "Stage 7: Preparing the source-grounded draft..."
    );


    // Generate the subject
    const subject = clipText(

        company + " — " + angle,

        100
    );


    // Generate the message using grounded information
    const body = [

        "Hi " + firstName + ",",

        "I came across this reported development: " +
            fact + ".",

        "Our offering is " +
            product + ".",

        "Given that development, would you be open " +
            "to a brief conversation about " +
            angle + "?",

        "Best regards,\n[Your name]"

    ].join("\n\n");


    return {

        subject,

        body,

        angle,

        method,

        warning,

        reviewedFact: fact,

        sourceUrl: hook.sourceUrl,

        source: hook.source,

        hookScore: hook.totalScore,

        createdAt: new Date().toISOString(),

        status: "Awaiting human review",

        approvedAt: null
    };
}