// /netlify/functions/tasting-session.js
const { getStore } = require("@netlify/blobs");

// Helper function to fetch the current live state or initialize a fresh one
async function getSessionState(store) {
    let state = await store.get("blindtaster_live_state", { type: "json" });
    if (!state) {
        state = {
            currentMode: 'drinker',
            isHostUnlocked: false,
            currentDrinker: null,
            liveTasters: [],
            flights: [
                {
                    id: "flight-1",
                    number: 1,
                    theme: "Napa Cabernet Showdown",
                    revealed: false,
                    cloudPublished: false,
                    wines: [
                        { placeholder: "Wine A", label: "Caymus Vineyards Cabernet 2021" },
                        { placeholder: "Wine B", label: "Silver Oak Napa Valley 2019" },
                        { placeholder: "Wine C", label: "Stag's Leap Artemis 2020" }
                    ]
                }
            ],
            submissions: [],
            globalRankingEnabled: false,
            globalRankingsPublished: false,
            globalRankings: []
        };
    }
    return state;
}

exports.handler = async function (event, context) {
    if (event.httpMethod !== "POST") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }

    try {
        // Initialize the persistent storage engine block
        const store = getStore("tasting-room-store");
        let memorySessionCache = await getSessionState(store);
        
        const body = JSON.parse(event.body);
        const { action, payload, taster } = body;

        switch (action) {
            case "read":
                break; 
            case "joinRegistry":
                if (taster && !memorySessionCache.liveTasters.includes(taster)) {
                    memorySessionCache.liveTasters.push(taster);
                }
                break;
            case "leaveRegistry":
                if (taster) {
                    memorySessionCache.liveTasters = memorySessionCache.liveTasters.filter(t => t !== taster);
                }
                break;
            case "createFlight":
                const nextNum = memorySessionCache.flights.length + 1;
                memorySessionCache.flights.push({
                    id: `flight-${Date.now()}`,
                    number: nextNum,
                    theme: payload.theme,
                    revealed: false,
                    cloudPublished: false,
                    wines: payload.wines
                });
                break;
            case "submitScores":
                memorySessionCache.submissions = memorySessionCache.submissions.filter(
                    s => !(s.drinker === payload.submission.drinker && s.flightId === payload.submission.flightId)
                );
                memorySessionCache.submissions.push(payload.submission);
                break;
            case "submitGlobalRankings":
                if (taster) {
                    memorySessionCache.globalRankings = memorySessionCache.globalRankings.filter(r => r.drinker !== taster);
                    memorySessionCache.globalRankings.push({
                        drinker: taster,
                        rankings: payload.rankings
                    });
                }
                break;
            case "toggleReveal":
                const fR = memorySessionCache.flights.find(f => f.id === payload.flightId);
                if (fR) fR.revealed = !fR.revealed;
                break;
            case "toggleCloud":
                const fC = memorySessionCache.flights.find(f => f.id === payload.flightId);
                if (fC) fC.cloudPublished = !fC.cloudPublished;
                break;
            case "deleteFlight":
                memorySessionCache.flights = memorySessionCache.flights.filter(f => f.id !== payload.flightId);
                memorySessionCache.submissions = memorySessionCache.submissions.filter(s => s.flightId !== payload.flightId);
                break;
            case "toggleGlobalRanking":
                memorySessionCache.globalRankingEnabled = !memorySessionCache.globalRankingEnabled;
                if (!memorySessionCache.globalRankingEnabled) {
                    memorySessionCache.globalRankingsPublished = false;
                }
                break;
            case "togglePublishGlobalRankings":
                memorySessionCache.globalRankingsPublished = !memorySessionCache.globalRankingsPublished;
                break;
            case "resetAll":
                memorySessionCache.flights = [];
                memorySessionCache.submissions = [];
                memorySessionCache.globalRankings = [];
                memorySessionCache.liveTasters = [];
                memorySessionCache.globalRankingEnabled = false;
                memorySessionCache.globalRankingsPublished = false;
                break;
        }

        // Commit updates to Netlify database storage
        await store.setJSON("blindtaster_live_state", memorySessionCache);

        return {
            statusCode: 200,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(memorySessionCache)
        };
    } catch (e) {
        return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
    }
};