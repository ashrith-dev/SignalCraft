
// Initial hook selection thresholds
const HOOK_RULES = {

    minimumProductScore: 4,
    minimumRoleScore: 2,
    minimumTotalScore: 45

};


// Screen evidence and recommend the best hook
export function verifyAndSelectHook(signals, prospect) {

    const evaluatedSignals = signals.map(signal => {

        const validSource = getSourceDomain(
            signal.sourceUrl
        );

        const supportingSources = findSupportingSources(

            signal,
            signals,
            prospect

        );

        const conflicts = findPotentialConflicts(

            signal,
            signals,
            prospect

        );


        let evidenceScore = 0;

        let evidenceStatus = "Source unavailable";


        if (validSource) {

            evidenceScore = 4;

            evidenceStatus = "Single-source report";

        }


        if (validSource && supportingSources.length > 0) {

            evidenceScore = 7;

            evidenceStatus =
                "Similar reporting across different domains";

        }


        if (conflicts.length > 0) {

            evidenceScore = 0;

            evidenceStatus =
                "Potentially conflicting reporting";

        }


        // Include source-evidence points (20% weight)
        const updatedScore = Math.min(

            100,

            Math.round(
                (signal.totalScore + evidenceScore * 2) * 10
            ) / 10

        );


        const rejectionReasons = [];


        if (!validSource) {

            rejectionReasons.push(
                "No valid supporting source."
            );

        }


        if (conflicts.length > 0) {

            rejectionReasons.push(
                "Potentially contradictory information."
            );

        }


        if (signal.signalKind !== "Reported event") {

            rejectionReasons.push(
                "The headline is commentary or a topic mention, not a clear reported event."
            );

        }


        if (signal.scores.product < HOOK_RULES.minimumProductScore) {

            rejectionReasons.push(
                "Insufficient product relevance."
            );

        }


        if (

            signal.scores.role !== null &&

            signal.scores.role < HOOK_RULES.minimumRoleScore

        ) {

            rejectionReasons.push(
                "Insufficient role relevance."
            );

        }


        if (updatedScore < HOOK_RULES.minimumTotalScore) {

            rejectionReasons.push(
                "Overall score is below the hook selection threshold."
            );

        }


        const eligible = rejectionReasons.length === 0;


        return {

            ...signal,

            scores: {

                ...signal.scores,

                credibility: evidenceScore

            },

            totalScore: updatedScore,

            evidenceStatus,

            supportingSources,

            conflicts,

            eligible,

            rejectionReasons,

            recommendation: eligible

                ? "Eligible for source review"

                : "Not suitable as an outreach hook",

            verificationStatus: "Source review required"

        };

    });


    // Rank signals using the updated weighted scores
    evaluatedSignals.sort((a, b) =>
        b.totalScore - a.totalScore
    );


    // Select the highest-scoring eligible signal
    const recommendedHook = evaluatedSignals.find(
        signal => signal.eligible
    ) || null;


    return {

        signals: evaluatedSignals,

        recommendedHook

    };

}


// Identify similar reporting from another domain
function findSupportingSources(signal, signals, prospect) {

    if (
        !getSourceDomain(signal.sourceUrl) ||
        signal.signalKind !== "Reported event"
    ) {

        return [];

    }


    const matches = signals.filter(other => {

        if (other.id === signal.id) {
            return false;
        }


        if (other.signalKind !== "Reported event") {
            return false;
        }


        // Exclude the same publisher domain
        const sourceA = getSourceDomain(signal.sourceUrl);
        const sourceB = getSourceDomain(other.sourceUrl);

        if (!sourceB || sourceA === sourceB) {

            return false;

        }


        // Avoid counting identical headlines as corroboration
        if (

            normalizeEvidence(signal.evidence) ===
            normalizeEvidence(other.evidence)

        ) {

            return false;

        }


        const sameCategory = signal.categories.some(category =>

            other.categories.includes(category)

        );


        if (!sameCategory) {

            return false;

        }


        if (
            hasOppositeDirection(
                signal.evidence,
                other.evidence
            )
        ) {

            return false;

        }


        const similarity = evidenceOverlap(

            signal.evidence,

            other.evidence,

            prospect

        );


        return similarity >= 0.45;

    });


    return [...new Map(

        matches.map(article => [

            getSourceDomain(article.sourceUrl),

            {
                title: article.evidence,
                source: article.source,
                url: article.sourceUrl
            }

        ])

    ).values()];

}


// Identify potentially conflicting headlines
function findPotentialConflicts(signal, signals, prospect) {

    return signals

        .filter(other => {

            if (other.id === signal.id) {

                return false;

            }


            const sameCategory = signal.categories.some(category =>

                other.categories.includes(category)

            );


            if (!sameCategory) {

                return false;

            }


            const similarity = evidenceOverlap(

                signal.evidence,

                other.evidence,

                prospect

            );


            if (similarity < 0.25) {

                return false;

            }


            return hasOppositeDirection(

                signal.evidence,

                other.evidence

            );

        })

        .map(article => ({

            title: article.evidence,

            source: article.source,

            url: article.sourceUrl

        }));

}


// Detect opposing business developments
function hasOppositeDirection(textA, textB) {

    const opposingPatterns = [

        {
            positive: /\b(hiring|hires|recruiting|recruitment)\b/i,

            negative: /\b(layoffs|hiring freeze|job cuts|stops hiring)\b/i
        },

        {
            positive: /\b(expands|expansion|expanding)\b/i,

            negative: /\b(closing|closures|shrinking|scales back)\b/i
        },

        {
            positive: /\b(acquires|acquisition|merger)\b/i,

            negative: /\b(cancelled|canceled|abandoned|blocked)\b/i
        },

        {
            positive: /\b(launches|launch|rollout)\b/i,

            negative: /\b(cancelled|canceled|postponed|delayed)\b/i
        }

    ];


    return opposingPatterns.some(rule =>

        (

            rule.positive.test(textA) &&

            rule.negative.test(textB)

        ) ||

        (

            rule.negative.test(textA) &&

            rule.positive.test(textB)

        )

    );

}


// Calculate meaningful word overlap between headlines
function evidenceOverlap(textA, textB, prospect) {

    const wordsA = getEvidenceWords(textA, prospect);

    const wordsB = getEvidenceWords(textB, prospect);


    if (wordsA.size === 0 || wordsB.size === 0) {

        return 0;

    }


    const commonWords = [...wordsA].filter(word =>

        wordsB.has(word)

    ).length;


    if (commonWords < 2) {

        return 0;

    }


    const union = new Set([

        ...wordsA,

        ...wordsB

    ]);


    return commonWords / union.size;

}


// Remove generic words and prospect/company names
function getEvidenceWords(text, prospect) {

    const stopWords = new Set([

        "the", "and", "for", "with", "from",
        "this", "that", "its", "has", "have",
        "was", "were", "are", "will", "new"

    ]);


    const excludedNames = normalizeEvidence(

        prospect.companyName + " " + prospect.prospectName

    ).split(" ");


    excludedNames.forEach(word => stopWords.add(word));


    return new Set(

        normalizeEvidence(text)

            .split(" ")

            .filter(word =>

                word.length >= 3 &&

                !stopWords.has(word)

            )

    );

}


// Normalize evidence text
function normalizeEvidence(text) {

    return String(text || "")

        .normalize("NFKC")

        .toLowerCase()

        .replace(/[^\p{L}\p{N}]+/gu, " ")

        .replace(/\s+/g, " ")

        .trim();

}


// Group websites using a simplified domain heuristic
function getSourceDomain(url) {

    try {

        const parsed = new URL(url);


        if (
            parsed.protocol !== "https:" &&
            parsed.protocol !== "http:"
        ) {

            return null;

        }


        if (parsed.username || parsed.password) {

            return null;

        }


        const parts = parsed.hostname
            .toLowerCase()
            .split(".");


        const commonSuffixes = [

            "co.uk", "com.au", "co.in",

            "co.nz", "co.za", "com.br"

        ];


        const suffix = parts.slice(-2).join(".");


        if (commonSuffixes.includes(suffix)) {

            return parts.slice(-3).join(".");

        }


        return suffix;

    } catch {

        return null;

    }

}
