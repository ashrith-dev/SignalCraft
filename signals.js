const SIGNAL_RULES = [

    {
        category: "Hiring & Workforce",
        pattern: /\b(hiring|hire|hires|recruitment|recruiting|vacancies|workforce|layoffs|hiring freeze|job cuts|recruits|recruited|job openings)\b/i
    },

    {
        category: "Funding & Investment",
        pattern: /\b(funding|funded|fundraising|investment|invests|raised|raises|series [a-f]|venture capital|invested|raises capital|secured funding|funding round|capital expenditure|capex)\b/i
    },

    {
        category: "Business Expansion",
        pattern: /\b(expansion|expands|expanding|new market|new office|new facility|new region|scaling|new data centers?|new data centres?|new campus|expansion into)\b/i
    },

    {
        category: "Product Launch",
        pattern: /\b(launch|launches|launched|unveils|introduces|new product|new platform|rollout|rolls out|rolled out|now available|releases|released|debuts|brings|makes available|becomes available)\b/i
    },

    {
        category: "Technology Initiative",
        pattern: /\b(artificial intelligence|ai|automation|cloud|infrastructure|digital transformation|modernization|modernisation|deploys|deployed|adopts|adopted|implements|implemented|data centers?|data centres?|gpu|computing|compute|servers?)\b/i
    },

    {
        category: "Partnership & Acquisition",
        pattern: /\b(partnership|partners|collaboration|acquisition|acquires|merger|merges|partnered|teams up|joins forces|agreement|acquired|signed|deal)\b/i
    },

    {
        category: "Leadership Change",
        pattern: /\b(appoints|appointment|new ceo|new cto|new cfo|leadership change|steps down|resigns|appointed|named)\b/i
    },

    {
        category: "Business Challenge",
        pattern: /\b(challenge|challenges|struggles|restructuring|cost cutting|cost-cutting|decline|shortage|disruption|lawsuit|sues|countersues|legal dispute)\b/i
    }
];


// Scoring weights
const SCORE_WEIGHTS = {
    product: 35,
    role: 30,
    credibility: 20,
    recency: 15
};

let embeddingModelPromise = null;


// Professional role profiles
const ROLE_PROFILES = [

    {
        pattern: /\b(ceo|chief executive officer|founder|managing director)\b/i,

        context:
            "Business strategy, company growth, innovation, investment, efficiency and strategic partnerships",

        categoryScores: {
            "Hiring & Workforce": 6,
            "Funding & Investment": 9,
            "Business Expansion": 9,
            "Product Launch": 8,
            "Technology Initiative": 8,
            "Partnership & Acquisition": 9,
            "Leadership Change": 7,
            "Business Challenge": 7
        }
    },

    {
        pattern: /\b(coo|operations|chief operating officer)\b/i,

        context:
            "Operational efficiency, workflow automation, process improvement, productivity and scaling",

        categoryScores: {
            "Hiring & Workforce": 8,
            "Business Expansion": 9,
            "Technology Initiative": 9,
            "Business Challenge": 9,
            "Product Launch": 6
        }
    },

    {
        pattern: /\b(cto|cio|technology|engineering|it|chief technology officer)\b/i,

        context:
            "Technology infrastructure, software development, cloud computing, automation and digital transformation",

        categoryScores: {
            "Technology Initiative": 10,
            "Product Launch": 9,
            "Business Expansion": 7,
            "Hiring & Workforce": 7,
            "Partnership & Acquisition": 7
        }
    },

    {
        pattern: /\b(hr|human resources|recruitment|talent)\b/i,

        context:
            "Recruitment, workforce management, employee productivity and talent development",

        categoryScores: {
            "Hiring & Workforce": 10,
            "Leadership Change": 8,
            "Business Expansion": 7,
            "Business Challenge": 7
        }
    },

    {
        pattern: /\b(sales|marketing|revenue|growth)\b/i,

        context:
            "Customer acquisition, revenue growth, sales efficiency and market expansion",

        categoryScores: {
            "Product Launch": 9,
            "Business Expansion": 9,
            "Partnership & Acquisition": 8,
            "Technology Initiative": 6
        }
    },

    {
        pattern: /\b(cfo|finance|chief financial officer)\b/i,

        context:
            "Financial operations, budgeting, investment and cost efficiency",

        categoryScores: {
            "Funding & Investment": 10,
            "Partnership & Acquisition": 8,
            "Business Challenge": 9,
            "Business Expansion": 7
        }
    }
];


// Extract business signals
function extractSignals(articles, prospect) {

    const signals = [];

    articles.forEach(article => {

        // Check whether the target company is mentioned
        if (!containsPhrase(
            article.title,
            prospect.companyName
        )) {
            return;
        }

        const matchingRules = SIGNAL_RULES.filter(rule =>
            rule.pattern.test(article.title)
        );

        if (matchingRules.length === 0) {
            return;
        }

        const personMention = containsPhrase(
            article.title,
            prospect.prospectName
        );

        let signalKind = classifySignalKind(article.title);

        // Check whether the event appears to concern
        // an action taken by the target company
        if (
            signalKind === "Reported event" &&
            !isCompanyEventCandidate(
                article.title,
                prospect.companyName
            )
        ) {
            signalKind = "Topic mention";
        }

        const legalEvent =
            /\b(lawsuit|sues|countersues|legal dispute)\b/i
                .test(article.title);

        const categories = matchingRules.map(rule => {

            if (
                rule.category === "Technology Initiative" &&
                (
                    signalKind !== "Reported event" ||
                    legalEvent
                )
            ) {
                return "Technology Discussion";
            }

            return rule.category;
        });

        signals.push({

            id: signals.length + 1,

            categories: [...new Set(categories)],

            evidence: article.title,

            source: article.source,

            sourceUrl: article.url,

            indexedDate: article.indexedDate,

            dateType: article.dateType,

            researchProvider: article.researchProvider,

            prospectMentioned: personMention,

            scope: personMention
                ? "Prospect-related candidate"
                : "Company-level candidate",

            signalKind,

            verificationStatus: "Requires verification"
        });
    });

    console.log("Extracted signals:", signals);

    return signals;
}


// Improved reported-event recognition
const REPORTED_EVENT =
    /\b(launch(?:es|ed)|announc(?:es|ed)|expand(?:s|ed)|hire(?:s|d)|rais(?:es|ed)|funded|invest(?:s|ed)|acquir(?:es|ed)|appoint(?:s|ed)|introduc(?:es|ed)|unveil(?:s|ed)|deploy(?:s|ed)|implement(?:s|ed)|adopt(?:s|ed)|automates|layoffs|resigns|rolls? out|rolled out|partners? with|partnered with|teams up with|joins forces with|opens?|opened|builds?|built|releases?|released|debuts?|signed|signs|secures?|secured|countersues|sues)\b/i;


// Alternative announcement expressions
const ALTERNATIVE_EVENTS = [

    /\bbrings?\b.{1,120}\bto\b/i,

    /\bmakes?\b.{1,120}\bavailable\b/i,

    /\b(?:now|becomes?) available\b/i,

    /\b(?:enters?|entered) a new market\b/i,

    /\b(?:completes?|completed) (?:an? )?acquisition\b/i,

    /\b(?:hiring|recruiting) (?:for|new|more|\d+)\b/i
];


// Classify signal type
function classifySignalKind(title) {

    // Reject uncertain developments
    const uncertainty =
        /\b(nears|might|could|may|in talks|consider(?:s|ing)|plans? to|planned|rumou?red|reportedly considering|expects? to|set to|aims? to|hopes? to|will|would|propos(?:es|ed)|mulls|weighs|seeks? to)\b/i;

    if (uncertainty.test(title)) {
        return "Proposed / uncertain event";
    }


    // Identify general discussion or opinion
    const commentary =
        /\b(opinion|not convinced|admits|believes|thinks|questions|argues|predicts|what if|why|how to|risks of|analysis|review of)\b/i;

    if (
        commentary.test(title) ||
        /\?\s*$/.test(title)
    ) {
        return "Discussion / commentary";
    }


    // Identify disputed or canceled developments
    const negatedEvent =
        /\b(denies|denied|not launching|not investing|not acquiring|cancell?ed|postponed|delayed|blocked|abandoned)\b/i;

    if (negatedEvent.test(title)) {
        return "Proposed / uncertain event";
    }


    // Identify reported announcements
    const reported =
        REPORTED_EVENT.test(title) ||
        ALTERNATIVE_EVENTS.some(pattern =>
            pattern.test(title)
        );

    if (reported) {
        return "Reported event";
    }


    // Reported speech is not necessarily a business event
    if (
        /\b(says|said|claims|warns|suggests)\b/i.test(title)
    ) {
        return "Discussion / commentary";
    }

    return "Topic mention";
}


// Check company-to-event relationship
function isCompanyEventCandidate(title, company) {

    // Remove a short publisher prefix if present
    const headline = String(title).replace(
        /^[^|]{1,40}\|\s*/,
        ""
    );

    const text = normalizeText(headline);
    const name = normalizeText(company);

    if (!name) {
        return false;
    }

    const event = REPORTED_EVENT.exec(text);

    const alternative = ALTERNATIVE_EVENTS
        .map(pattern => pattern.exec(text))
        .filter(Boolean)
        .sort((a, b) => a.index - b.index)[0];

    const first = [event, alternative]
        .filter(Boolean)
        .sort((a, b) => a.index - b.index)[0];

    if (!first) {
        return false;
    }

    const before = text.slice(0, first.index).trim();

    const startsWithCompany =
        before === name ||
        before.startsWith(name + " ") ||
        before.startsWith("the " + name + " ") ||
        before === "the " + name;

    if (!startsWithCompany) {
        return false;
    }

    // Avoid obvious negation and competitor references
    return !/\b(not|never|denies|denied|competitor|rival)\b/i
        .test(before);
}


// Load free browser-based AI embedding model
async function loadEmbeddingModel() {

    if (!embeddingModelPromise) {

        embeddingModelPromise = (async function () {

            const { pipeline, env } = await import(
                "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1"
            );

            env.allowLocalModels = false;

            return await pipeline(
                "feature-extraction",
                "Xenova/all-MiniLM-L6-v2",
                {
                    device: "wasm",
                    dtype: "q8"
                }
            );

        })();
    }

    try {

        return await embeddingModelPromise;

    } catch (error) {

        embeddingModelPromise = null;

        throw error;
    }
}


// Generate sentence embeddings
async function createEmbeddings(sentences) {

    const model = await loadEmbeddingModel();

    const output = await model(sentences, {
        pooling: "mean",
        normalize: true
    });

    return output.tolist();
}


// Calculate cosine similarity
function cosineSimilarity(vectorA, vectorB) {

    let dotProduct = 0;
    let magnitudeA = 0;
    let magnitudeB = 0;

    for (let i = 0; i < vectorA.length; i++) {

        dotProduct += vectorA[i] * vectorB[i];

        magnitudeA += vectorA[i] * vectorA[i];

        magnitudeB += vectorB[i] * vectorB[i];
    }

    const denominator =
        Math.sqrt(magnitudeA) *
        Math.sqrt(magnitudeB);

    if (denominator === 0) {
        return 0;
    }

    return dotProduct / denominator;
}


// Convert similarity to heuristic score
function similarityToScore(similarity) {

    const scaled =
        ((similarity - 0.15) / 0.5) * 10;

    return Math.max(
        0,
        Math.min(10, scaled)
    );
}


// Find the relevant role profile
function getRoleProfile(designation) {

    return ROLE_PROFILES.find(profile =>
        profile.pattern.test(designation)
    ) || null;
}


// Create professional role context
function getRoleContext(designation) {

    if (!designation.trim()) {
        return "";
    }

    const profile = getRoleProfile(designation);

    return profile
        ? `${designation}: ${profile.context}`
        : designation;
}


// Evaluate role and signal-category compatibility
function getRoleCategoryFit(
    designation,
    categories,
    signalKind
) {

    // Do not boost uncertain or discussion-based signals
    if (signalKind !== "Reported event") {
        return null;
    }

    const profile = getRoleProfile(designation);

    if (!profile) {
        return null;
    }

    const scores = categories

        .map(category =>
            profile.categoryScores[category]
        )

        .filter(score =>
            typeof score === "number"
        );

    if (scores.length === 0) {
        return null;
    }

    return Math.max(...scores);
}


// Combine semantic relevance with category relevance
function calculateHybridRoleScore(
    semanticScore,
    categoryScore
) {

    if (categoryScore === null) {
        return semanticScore;
    }

    return (
        semanticScore * 0.35 +
        categoryScore * 0.65
    );
}


// Rank extracted business signals
async function rankSignals(signals, prospect) {

    if (signals.length === 0) {

        return {
            signals: [],
            method: "Not required",
            warning: ""
        };
    }

    const productText = prospect.productDescription;

    const roleText = getRoleContext(
        prospect.designation
    );

    let embeddings = null;

    let method =
        "AI semantic similarity + role-category rules";

    let warning = "";


    // AI relevance scoring
    try {

        showStatus(
            "Stage 5: Loading AI model...",
            "loading"
        );

        embeddings = await createEmbeddings([

            productText,

            roleText || productText,

            ...signals.map(signal => signal.evidence)
        ]);

        showStatus(
            "Stage 5: Evaluating signals using hybrid relevance scoring...",
            "loading"
        );

    } catch (error) {

        console.warn(
            "AI model unavailable:",
            error
        );

        embeddings = null;

        method =
            "Keyword fallback + role-category rules";

        warning =
            "AI model unavailable. Keyword-based relevance scoring used.";
    }


    const rankedSignals = signals.map((signal, index) => {

        let productScore;

        let semanticRoleScore = null;


        // Semantic relevance
        if (embeddings) {

            const signalVector = embeddings[index + 2];

            productScore = similarityToScore(
                cosineSimilarity(
                    embeddings[0],
                    signalVector
                )
            );

            if (roleText) {

                semanticRoleScore = similarityToScore(
                    cosineSimilarity(
                        embeddings[1],
                        signalVector
                    )
                );
            }

        } else {

            // Keyword fallback
            productScore = keywordRelevance(
                productText,
                signal.evidence
            );

            if (roleText) {

                semanticRoleScore = keywordRelevance(
                    roleText,
                    signal.evidence
                );
            }
        }


        // Role-category relevance
        const categoryRoleScore = roleText

            ? getRoleCategoryFit(
                prospect.designation,
                signal.categories,
                signal.signalKind
            )

            : null;


        // Hybrid role scoring
        let roleScore = null;

        if (semanticRoleScore !== null) {

            roleScore = calculateHybridRoleScore(
                semanticRoleScore,
                categoryRoleScore
            );
        }


        // Source evidence is evaluated in verification.js
        const credibilityScore = null;

        const recencyScore = calculateRecency(
            signal.indexedDate
        );


        // Weighted total
        const totalScore =

            productScore *
                SCORE_WEIGHTS.product / 10 +

            (roleScore ?? 0) *
                SCORE_WEIGHTS.role / 10 +

            (credibilityScore ?? 0) *
                SCORE_WEIGHTS.credibility / 10 +

            (recencyScore ?? 0) *
                SCORE_WEIGHTS.recency / 10;


        let recommendation = "Low relevance";

        if (signal.signalKind !== "Reported event") {

            recommendation =
                "Review context before using";

        } else if (
            productScore >= 6 &&
            roleScore !== null &&
            roleScore >= 4 &&
            totalScore >= 50
        ) {

            recommendation =
                "Priority candidate for verification";

        } else if (productScore >= 4) {

            recommendation =
                "Potentially relevant";
        }


        return {

            ...signal,

            scores: {

                product: roundScore(productScore),

                role: roleScore === null
                    ? null
                    : roundScore(roleScore),

                credibility: credibilityScore,

                recency: recencyScore
            },

            roleScoreBreakdown: {

                semantic: semanticRoleScore === null
                    ? null
                    : roundScore(semanticRoleScore),

                category: categoryRoleScore
            },

            totalScore: roundScore(totalScore),

            recommendation,

            rankingMethod: method
        };
    });


    rankedSignals.sort((a, b) =>
        b.totalScore - a.totalScore
    );

    console.log("Ranked signals:", rankedSignals);

    return {
        signals: rankedSignals,
        method,
        warning
    };
}


// Calculate recency score
function calculateRecency(value) {

    if (!value) {
        return null;
    }

    let date;

    const gdeltDate = String(value).match(
        /^(\d{4})(\d{2})(\d{2})T/
    );

    if (gdeltDate) {

        date = Date.UTC(
            Number(gdeltDate[1]),
            Number(gdeltDate[2]) - 1,
            Number(gdeltDate[3])
        );

    } else {

        date = new Date(value).getTime();
    }

    if (!Number.isFinite(date)) {
        return null;
    }

    const ageInDays =
        (Date.now() - date) / 86400000;

    if (ageInDays < -1) return null;

    if (ageInDays <= 7) return 10;

    if (ageInDays <= 30) return 8;

    if (ageInDays <= 60) return 6;

    if (ageInDays <= 90) return 4;

    return 1;
}


// Keyword relevance fallback
function keywordRelevance(context, evidence) {

    const stopWords = new Set([

        "the",
        "and",
        "for",
        "with",
        "that",
        "this",
        "from",
        "are",
        "our",
        "using"
    ]);

    const words = [...new Set(

        normalizeText(context)

            .split(" ")

            .filter(word =>
                word.length >= 2 &&
                !stopWords.has(word)
            )
    )];

    if (words.length === 0) {
        return 0;
    }

    const matches = words.filter(word =>
        containsPhrase(evidence, word)
    ).length;

    return Math.min(
        10,
        (matches / words.length) * 10
    );
}


// Normalize text
function normalizeText(value) {

    return String(value || "")

        .normalize("NFKC")

        .toLowerCase()

        .replace(/[^\p{L}\p{N}]+/gu, " ")

        .replace(/\s+/g, " ")

        .trim();
}


// Match complete phrases
function containsPhrase(text, phrase) {

    const normalizedText = normalizeText(text);

    const normalizedPhrase = normalizeText(phrase);

    if (!normalizedPhrase) {
        return false;
    }

    return (` ${normalizedText} `).includes(
        ` ${normalizedPhrase} `
    );
}


// Round scores to one decimal place
function roundScore(value) {

    return Math.round(value * 10) / 10;
}