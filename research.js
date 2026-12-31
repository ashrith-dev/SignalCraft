const GDELT_API =
    "https://api.gdeltproject.org/api/v2/doc/doc";

const HACKERNEWS_API =
    "https://hn.algolia.com/api/v1/";

let lastGdeltRequestTime = 0;
let gdeltUnavailableUntil = 0;

const BUSINESS_EVENTS = [
    "hiring",
    "recruitment",
    "funding",
    "investment",
    "expansion",
    "launch",
    "launches",
    "partnership",
    "acquisition",
    "automation",
    "infrastructure",
    "announces",
    "appoints",
    "deploys",
    "implements",
    "raises",
    "opens",
    "partners",
    "unveils",
    "builds"
];

// Company research
async function researchCompany(companyName) {
    return searchResearch(companyName, "");
}

// Prospect research
async function researchPerson(companyName, prospectName) {
    return searchResearch(companyName, prospectName);
}

// Main research engine
async function searchResearch(companyName, prospectName) {
    const company = cleanSearchTerm(companyName);
    const person = cleanSearchTerm(prospectName);

    if (!company) {
        throw new Error("Invalid company name.");
    }

    let gdeltArticles = null;
    let gdeltError = null;

    function filterRelevant(articles) {
        return articles.filter(article =>
            containsResearchPhrase(article.title, company) &&
            (!person ||
                containsResearchPhrase(article.title, person))
        );
    }

    // Try GDELT
    try {
        if (Date.now() < gdeltUnavailableUntil) {
            throw new Error("GDELT temporarily unavailable.");
        }

        gdeltArticles = await fetchGDELT(company, person);

        const usefulArticles = gdeltArticles.filter(article =>
            containsResearchPhrase(article.title, company) &&
            getBusinessEventScore(article.title) >= 10
        );

        if (person && usefulArticles.length >= 3) {
            return {
                articles: prioritizeArticles(
                    filterRelevant(gdeltArticles)
                ),
                provider: "GDELT",
                warning: ""
            };
        }

    } catch (error) {
        gdeltError = error.message;
        gdeltUnavailableUntil = Date.now() + 60000;

        console.warn("GDELT unavailable:", gdeltError);
    }

    // Supplement research with Hacker News
    try {
        const fallback = await fetchHackerNews(company, person);

        const combinedArticles = filterRelevant(
            removeDuplicates([
                ...(gdeltArticles || []),
                ...fallback.articles
            ])
        );

        const provider =
            gdeltArticles && gdeltArticles.length > 0
                ? "GDELT + Hacker News"
                : "Hacker News";

        let warning = gdeltError
            ? "GDELT unavailable; fallback research used."
            : "Primary research supplemented with additional results.";

        if (fallback.warning) {
            warning += " " + fallback.warning;
        }

        return {
            articles: prioritizeArticles(combinedArticles),
            provider,
            warning
        };

    } catch (error) {

        if (gdeltArticles !== null) {
            return {
                articles: prioritizeArticles(
                    filterRelevant(gdeltArticles)
                ),
                provider: "GDELT",
                warning: "Fallback research unavailable."
            };
        }

        throw new Error(
            "Research providers are currently unavailable."
        );
    }
}

// GDELT research
async function fetchGDELT(company, person) {
    let query = `"${company}"`;

    if (person) {
        query += ` "${person}"`;
    } else {
        query += ` (${BUSINESS_EVENTS.join(" OR ")})`;
    }

    query += " sourcelang:english";

    const params = new URLSearchParams({
        query,
        mode: "artlist",
        format: "json",
        maxrecords: "30",
        timespan: "3m"
    });

    const elapsed = Date.now() - lastGdeltRequestTime;

    if (elapsed < 10000) {
        await new Promise(resolve =>
            setTimeout(resolve, 10000 - elapsed)
        );
    }

    lastGdeltRequestTime = Date.now();

    const url = `${GDELT_API}?${params.toString()}`;

    console.log("GDELT query:", query);

    const data = await fetchJSON(url, 30000);

    if (!Array.isArray(data.articles)) {
        throw new Error("Unexpected GDELT response.");
    }

    const articles = data.articles
        .filter(article =>
            typeof article.title === "string" &&
            isSafeSourceUrl(article.url)
        )
        .map(article => ({
            title: article.title,
            url: article.url,
            source: article.domain ||
                new URL(article.url).hostname,
            indexedDate: article.seendate || "",
            dateType: "Indexed date",
            researchProvider: "GDELT",
            queryType: person ? "Prospect" : "Company"
        }));

    return removeDuplicates(articles);
}

// Improved Hacker News research
async function fetchHackerNews(company, person) {

    const cutoffDate = Math.floor(Date.now() / 1000)
        - (90 * 24 * 60 * 60);

    const baseQuery = person
        ? `${company} ${person}`
        : company;

    const queries = [
        {
            endpoint: "search",
            query: baseQuery
        },
        {
            endpoint: "search_by_date",
            query: baseQuery
        }
    ];

    // Target actual business developments
    if (!person) {

        const targetedKeywords = [
            "launches",
            "announces",
            "investment",
            "funding",
            "expands",
            "partnership",
            "infrastructure",
            "hiring",
            "deploys"
        ];

        targetedKeywords.forEach(keyword => {
            queries.push({
                endpoint: "search",
                query: `${company} ${keyword}`
            });
        });
    }

    let allArticles = [];
    let successfulRequests = 0;
    let failedRequests = 0;

    for (const { endpoint, query } of queries) {

        try {
            const params = new URLSearchParams({
                query,
                tags: "story",
                hitsPerPage: query === baseQuery ? "50" : "20",
                numericFilters: `created_at_i>${cutoffDate}`,
                restrictSearchableAttributes: "title"
            });

            const url =
                `${HACKERNEWS_API}${endpoint}?${params.toString()}`;

            console.log(
                "Hacker News query:",
                query,
                "| Method:",
                endpoint
            );

            const data = await fetchJSON(
                url,
                query === baseQuery ? 20000 : 8000
            );

            if (!Array.isArray(data.hits)) {
                throw new Error("Unexpected Hacker News response.");
            }

            successfulRequests++;

            const articles = data.hits

                .filter(article => {

                    if (
                        typeof article.title !== "string" ||
                        !isSafeSourceUrl(article.url)
                    ) {
                        return false;
                    }

                    const companyMatch =
                        containsResearchPhrase(article.title, company);

                    const personMatch =
                        !person ||
                        containsResearchPhrase(article.title, person);

                    return companyMatch && personMatch;
                })

                .map(article => ({
                    title: article.title,
                    url: article.url,
                    source: new URL(article.url).hostname,
                    indexedDate: article.created_at || "",
                    dateType: "Story submission date",
                    researchProvider: "Hacker News",
                    queryType: person ? "Prospect" : "Company"
                }));

            allArticles.push(...articles);

        } catch (error) {

            failedRequests++;

            console.warn(
                "Hacker News search failed:",
                endpoint,
                error.message
            );
        }
    }

    if (successfulRequests === 0) {
        throw new Error("All Hacker News requests failed.");
    }

    return {
        articles: prioritizeArticles(
            removeDuplicates(allArticles)
        ),
        warning: failedRequests > 0
            ? "One or more fallback searches were unavailable."
            : ""
    };
}

// Prioritize actionable articles
function prioritizeArticles(articles) {

    return removeDuplicates(articles)

        .map(article => ({
            ...article,
            businessEventScore: getBusinessEventScore(article.title)
        }))

        .sort((a, b) =>
            b.businessEventScore - a.businessEventScore ||
            getResearchDate(b.indexedDate) -
            getResearchDate(a.indexedDate)
        )

        .slice(0, 50);
}

// Use the same classifier as signals.js
function getBusinessEventScore(title) {

    const kind = typeof classifySignalKind === "function"
        ? classifySignalKind(title)
        : "Topic mention";

    let score = kind === "Reported event"
        ? 10
        : kind === "Proposed / uncertain event"
            ? 2
            : 0;

    if (
        /\b(stock price|shares rise|shares fall|stock market|price target)\b/i
            .test(title)
    ) {
        score -= 4;
    }

    if (
        typeof SIGNAL_RULES !== "undefined" &&
        SIGNAL_RULES.some(rule => rule.pattern.test(title))
    ) {
        score += 2;
    }

    return Math.max(0, score);
}

// Parse provider dates
function getResearchDate(value) {

    if (!value) {
        return 0;
    }

    const match = String(value).match(
        /^(\d{4})(\d{2})(\d{2})T/
    );

    if (match) {
        return Date.UTC(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3])
        );
    }

    const date = new Date(value).getTime();

    return Number.isFinite(date) ? date : 0;
}

// API requests with timeout
async function fetchJSON(url, timeoutMs) {

    const controller = new AbortController();

    const timeout = setTimeout(() => {
        controller.abort();
    }, timeoutMs);

    try {

        const response = await fetch(url, {
            signal: controller.signal
        });

        if (!response.ok) {
            throw new Error(
                "API request failed: " + response.status
            );
        }

        const text = await response.text();

        if (/^no articles found/i.test(text.trim())) {
            return { articles: [] };
        }

        return JSON.parse(text);

    } finally {
        clearTimeout(timeout);
    }
}

// Clean search inputs
function cleanSearchTerm(value) {

    return String(value || "")
        .replace(/["():]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// Normalize text
function normalizeResearchText(value) {

    return String(value || "")
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
}

// Match complete phrases
function containsResearchPhrase(text, phrase) {

    const normalizedText = normalizeResearchText(text);
    const normalizedPhrase = normalizeResearchText(phrase);

    return Boolean(normalizedPhrase) &&
        (` ${normalizedText} `).includes(
            ` ${normalizedPhrase} `
        );
}

// Validate source links
function isSafeSourceUrl(url) {

    try {

        const parsed = new URL(url);

        return (
            parsed.protocol === "https:" ||
            parsed.protocol === "http:"
        ) &&
            !parsed.username &&
            !parsed.password;

    } catch {
        return false;
    }
}

// Remove duplicate articles
function removeDuplicates(articles) {

    return [...new Map(
        articles.map(article => [
            article.url,
            article
        ])
    ).values()];
}