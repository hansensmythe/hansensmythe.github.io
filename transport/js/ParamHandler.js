import { MODELS } from './publicFlightsData.js';

export const MAXIMUM_PASSENGERS = 10;
export const MAXIMUM_TRIPS = 50;
export const MAXIMUM_YEARS = 10000;
export const DEPENDENT_PARAMS = {
    DISTANCEKM: 'distance',
    PROFILE: 'profile',
    MODEL: 'model',
    SECTORKM: 'sector',
    TRIPS: 'trips',
    TRIPTYPE: 'triptype',
    PASSENGERS: 'people',
};
const INDEPENDENT_PARAMS = {
    YEARS: 'years'
};
export const SLIDER_KM_RANGE = 0.30; // Percent higher or lower for kilometre range
export const MODEL_BUTTON_NAME = 'model';
export const FLIGHT_PROFILE_BUTTON_NAME = 'flightProfile';

/**
 * Called by FlightPerspectiveGenerator to read query parameters and apply the values to page controls
 * 
 * @returns {object} containing keys and values for any query parameters with new values
 */
export function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);

    // Add each changed parameter to the actionableParams
    const actionableParams = {};

    // Set independent parameters
    applyYearsParam();
    // Kick off chain of dependent parameters
    applyPassengersParam();

    return actionableParams;

    function applyYearsParam() {
        const years = getCleanQueryParam(INDEPENDENT_PARAMS.YEARS, 1, MAXIMUM_YEARS, false);
        if (years !== undefined) {
            const yearsRange = document.getElementById('yearsSlider');
            yearsRange.value = years;
            const yearsDisplay = document.getElementById('yearsDisplay');
            yearsDisplay.textContent = years;
        }
    }

    function applyPassengersParam() {
        const passengerCount = getCleanQueryParam(DEPENDENT_PARAMS.PASSENGERS, 0, MAXIMUM_PASSENGERS, true);
        if (passengerCount !== undefined) {
            const select = document.getElementById('passengerCountSelector');
            select.value = passengerCount;

            // Only proceed to trip type if passengerCount > 0
            if (passengerCount > 0) {
                actionableParams[DEPENDENT_PARAMS.PASSENGERS] = passengerCount;
                applyTripTypeParam();
            }
        }
    }

    function applyTripTypeParam() {
        const oneOrTwoWay = getCleanQueryParam(DEPENDENT_PARAMS.TRIPTYPE, 1, 2, true);
        if (oneOrTwoWay !== undefined) {
            const matchingRadioId = oneOrTwoWay == 2 ? 'return' : 'oneway';
            document.querySelector(`input[name="oneOrTwoWay"][value="${matchingRadioId}"]`).checked = true;

            // Only proceed to trip count if trip type is defined
            actionableParams[DEPENDENT_PARAMS.TRIPTYPE] = oneOrTwoWay;
            applyTripCountParam();
        }
    }

    function applyTripCountParam() {
        const tripCount = getCleanQueryParam(DEPENDENT_PARAMS.TRIPS, 0, MAXIMUM_TRIPS, true);
        if (tripCount !== undefined) {
            const select = document.getElementById('tripCountSelector');
            select.value = tripCount;

            // Only proceed to sector selection if tripCount > 0
            if (tripCount > 0) {
                actionableParams[DEPENDENT_PARAMS.TRIPS] = tripCount;
                applySectorParam();
            }
        }
    }

    function applySectorParam() {
        const sectorSlider = document.getElementById('sectorSlider');
        // Maximum slider value is calculated in initialization based on the model with the longest sector
        const sectorKm = getCleanQueryParam(DEPENDENT_PARAMS.SECTORKM, 1, sectorSlider.max, true);
        // We could just use falsiness here, as sectorKm will be > 0 if it's present at all
        if (sectorKm) {
            sectorSlider.value = sectorKm;
            actionableParams[DEPENDENT_PARAMS.SECTORKM] = sectorKm;

            // Dispatching an input event will display and update the model names.
            // Given a sector, we don't need to know the names of the aircraft displayed,
            // only the index number of the checked button.
            applyModelParam();
        }
    }

    function applyModelParam() {
         // There are currently 83 models. Although only a subset would be shown, we want to deal
         // with the MODELS index value for clarity, rather than the modelButton index value.
         // If the modelButton subset does not match the sector implied by the modelIndex, we ignore it.
         // We must NOT try to set the modelButton here, because FPG.replaceModelButtons must fire first.
        const modelIndex = getCleanQueryParam(DEPENDENT_PARAMS.MODEL, 0, 82, true);
        if (modelIndex !== undefined) {
            const model = MODELS[modelIndex];
            if (model !== undefined) {
                actionableParams[DEPENDENT_PARAMS.MODEL] = model;
                applyProfileParam();
            }
        }
    }

    function applyProfileParam() {
        // No model has more than four profiles
         // We must NOT try to set the profileButton here, because FPG.replaceProfileButtons must fire first.
        const profileIndex = getCleanQueryParam(DEPENDENT_PARAMS.PROFILE, 0, 3, true);
        if (profileIndex !== undefined) {
            // We don't need to return the whole profile: just return the selected index
            actionableParams[DEPENDENT_PARAMS.PROFILE] = profileIndex;
            applyDistanceParam();
        }
    }

    function applyDistanceParam() {
        const sectorSlider = document.getElementById('sectorSlider');
        // Allow up to SLIDER_KM_RANGE more kilometres for the trip distance
        const distanceKm = getCleanQueryParam(DEPENDENT_PARAMS.DISTANCEKM, 0, sectorSlider.max * (1 + SLIDER_KM_RANGE), false);
        if (distanceKm !== undefined) {
            const distanceRange = document.getElementById('distanceSlider');
            distanceRange.value = distanceKm;
            const distanceDisplay = document.getElementById('distanceDisplay');
            distanceDisplay.textContent = distanceKm;
        }
    }

    /**
     * Return an integer value from the query parameters if it exists and is between min and max values,
     * and cascade delete downstream query parameter values if this one is invalid.
     * 
     * @param {string} param - Query string key, e.g. 'people'
     * @param {number} minValue - Lowest acceptable value for parameter
     * @param {number} maxValue - Highest acceptable value for parameter 
     * @param {boolean} isCascadeDelete - If true and value is out of range delete all dependent params,
     *                                    else if true just delete the given param
     * @returns integer value from the given query parameter if possible, else undefined
     */
    function getCleanQueryParam(param, minValue, maxValue, isCascadeDelete) {
        const value = parseInt(params.get(param), 10);
        if (isNaN(value) || value < minValue || value > maxValue) {
            if (isCascadeDelete) {
                // Remove this and all dependent query parameters
                const paramValues = Object.values(DEPENDENT_PARAMS);
                const index = paramValues.indexOf(param);
                removeQueryParams(index);
            } else {
                removeQueryParam(param);
            }
            return undefined;
        }
        return value;
    }
}

/**
 * Remove a set of dependent query parameters from the URL. Query parameters are chained and dependent upon the existence
 * of other query parameters higher up the chain, in order: 'distance' (km of travel), 'profile' (profile index),
 * 'model' (model index), 'sector' (sector km), 'flights' (number of flights), and 'people' (passenger count)
 * 
 * @param {number} paramCount - Number of query parameters to remove, e.g. 2 would remove 'years' and 'distance'
 */
export function removeQueryParams(paramCount) {
    const url = new URL(window.location.href);
    Object.keys(DEPENDENT_PARAMS).forEach((key, index) => {
        // Index: 0 (years), 1 (distance), ... 5 (flights), 6 (people)
        if (paramCount >= index) {
            url.searchParams.delete(DEPENDENT_PARAMS[key]);
        }
    });
    window.history.replaceState({}, '', url.toString());
}

/**
 * Remove a single query parameter from the URL
 * 
 * @param {string} paramKey - The string used to identify the parameter in the URL query, e.g. 'years'
 */
function removeQueryParam(paramKey) {
    const url = new URL(window.location.href);
    url.searchParams.delete(paramKey);
    window.history.replaceState({}, '', url.toString());
}

/**
 * Add or update URL to include a query parameter
 * 
 * @param {string} key - query parameter name, e.g. 's' for sector in kilometres
 * @param {string} value - value string matching parameter, e.g. '2500'
 */
function setQueryParam(key, value) {
    // Parse the current URL
    const url = new URL(window.location);

    // Set or update the query parameter
    url.searchParams.set(key, value);

    // Update the browser URL without reloading
    window.history.replaceState({}, '', url.toString());
    // Use pushState if you want to preserve history, or replaceState if you want to replace the current entry
}

export function setPassengerCountParam(passengerCount) {
    setQueryParam(DEPENDENT_PARAMS.PASSENGERS, passengerCount);
}

export function setTripTypeParam(oneOrTwoWay) {
    setQueryParam(DEPENDENT_PARAMS.TRIPTYPE, oneOrTwoWay);
}

export function setTripCountParam(tripCount) {
    setQueryParam(DEPENDENT_PARAMS.TRIPS, tripCount);
}

export function setSectorKmParam(sectorKm) {
    setQueryParam(DEPENDENT_PARAMS.SECTORKM, sectorKm);
}

export function setProfileParam(profileIndex) {
    setQueryParam(DEPENDENT_PARAMS.PROFILE, profileIndex);
}

export function setModelParam(modelIndex) {
    setQueryParam(DEPENDENT_PARAMS.MODEL, modelIndex);
}

export function setDistanceKmParam(distanceKm) {
    setQueryParam(DEPENDENT_PARAMS.DISTANCEKM, distanceKm);
}

export function setYearsParam(years) {
    setQueryParam(INDEPENDENT_PARAMS.YEARS, years);
}
