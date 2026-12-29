import { CONTROLS } from './ControlHandler.js';
import { MODELS } from './publicFlightsData.js';

export const MAXIMUM_PASSENGERS = 10;
const DEFAULT_TRIPS = 1;
export const MAXIMUM_TRIPS = 50;
export const MAXIMUM_YEARS = 10000;
export const DEFAULT_SECTOR_KM = 10000;
export const DEPENDENT_PARAMS = {
    DISTANCEKM: 'distance',
    PROFILE: 'profile',
    MODEL: 'model',
    SECTORKM: 'sector',
    TRIPS: 'trips',
    TRIPTYPE: 'triptype',
    PASSENGERS: 'people',
};
export const INDEPENDENT_PARAMS = {
    DEBUG: 'debug',
    YEARS: 'years'
};
export const SLIDER_KM_RANGE = 0.50; // Percent higher or lower for kilometre range

export class ParamHandler {
    constructor(isDebug) {
        this.isDebug = isDebug;
        this.params = new URLSearchParams(window.location.search);
    }
    logIfDebug(msg, opt) {
        if (this.isDebug) {
            console.log(msg, opt);
        }
    }
    /**
     * Return an integer value from the query parameters if it exists and is between min and max values,
     * and cascade delete downstream query parameter values if this one is invalid.
     * 
     * @param {object} params - Query string key, e.g. 'people'
     * @param {string} param - Query string key, e.g. 'people'
     * @param {number} minValue - Lowest acceptable value for parameter
     * @param {number} maxValue - Highest acceptable value for parameter 
     * @param {boolean} isCascadeDelete - If true and value is out of range delete all dependent params,
     *                                    else if true just delete the given param
     * @returns integer value from the given query parameter if possible, else undefined
     */
    getCleanQueryParam(param, minValue, maxValue, isCascadeDelete) {
        const value = parseInt(this.params.get(param), 10);
        if (isNaN(value) || value < minValue || value > maxValue) {
            if (isCascadeDelete) {
                // Remove this and all dependent query parameters
                this.removeQueryParams(param);
            } else {
                this.removeQueryParam(param);
            }
            return undefined;
        }
        return value;
    }
    /**
     * Remove a set of dependent query parameters from the URL. Query parameters are chained and dependent upon the existence
     * of other query parameters higher up the chain, in order: 'distance' (km of travel), 'profile' (profile index),
     * 'model' (model index), 'sector' (sector km), 'flights' (number of flights), and 'people' (passenger count)
     * 
     * @param {string} param - The key of the dependent query parameter to remove, along with its dependents
     */
    removeQueryParams(param) {
        const paramValues = Object.values(DEPENDENT_PARAMS);
        const paramCount = paramValues.indexOf(param);
        const url = new URL(window.location.href);
        Object.keys(DEPENDENT_PARAMS).forEach((key, index) => {
            // Index: 0 (distance), 1 (profile), 2 (model), 3 (sector), 4 (trips), 5 (triptype), 6 (people)
            if (paramCount >= index) {
                if (url.searchParams.has(DEPENDENT_PARAMS[key])) {
                    url.searchParams.delete(DEPENDENT_PARAMS[key]);
                    this.logIfDebug(`removeQueryParams(${paramCount}) deleted ${DEPENDENT_PARAMS[key]}`);
                }
            }
        });
        window.history.replaceState({}, '', url.toString());
    }
    /**
     * Remove a single query parameter from the URL
     * 
     * @param {string} paramKey - The string used to identify the parameter in the URL query, e.g. 'years'
     */
    removeQueryParam(paramKey) {
        const url = new URL(window.location.href);
        if (url.searchParams.has(paramKey)) {
            url.searchParams.delete(paramKey);
            this.logIfDebug(`removeQueryParam deleted ${paramKey}`);
            window.history.replaceState({}, '', url.toString());
        }
    }
    /**
     * Add or update URL to include a query parameter
     * 
     * @param {string} key - query parameter name, e.g. 's' for sector in kilometres
     * @param {string} value - value string matching parameter, e.g. '2500'
     */
    setQueryParam(key, value) {
        // Parse the current URL
        const url = new URL(window.location);

        // Set or update the query parameter
        url.searchParams.set(key, value);
        this.logIfDebug(`setQueryParam set ${key}=${value}`);

        // Update the browser URL without reloading
        window.history.replaceState({}, '', url.toString());
        // Use pushState if you want to preserve history, or replaceState if you want to replace the current entry
    }
    setPassengerCountParam(passengerCount) {
        this.setQueryParam(DEPENDENT_PARAMS.PASSENGERS, passengerCount);
    }
    setTripTypeParam(oneOrTwoWay) {
        this.setQueryParam(DEPENDENT_PARAMS.TRIPTYPE, oneOrTwoWay);
    }
    setTripCountParam(tripCount) {
        this.setQueryParam(DEPENDENT_PARAMS.TRIPS, tripCount);
    }
    setSectorKmParam(sectorKm) {
        this.setQueryParam(DEPENDENT_PARAMS.SECTORKM, sectorKm);
    }
    setProfileParam(profileIndex) {
        this.setQueryParam(DEPENDENT_PARAMS.PROFILE, profileIndex);
    }
    setModelParam(modelIndex) {
        this.setQueryParam(DEPENDENT_PARAMS.MODEL, modelIndex);
    }
    setDistanceKmParam(distanceKm) {
        this.setQueryParam(DEPENDENT_PARAMS.DISTANCEKM, distanceKm);
    }
    setYearsParam(years) {
        this.setQueryParam(INDEPENDENT_PARAMS.YEARS, years);
    }
    /**
     * Called by FlightPerspectiveGenerator to read, validate, and return query parameters or associated objects such as model
     * 
     * @returns {object} containing keys and values for valid query parameters
     */
    getValidQueryParams() {
        const actionableParams = {};

        const years = this.getCleanQueryParam(INDEPENDENT_PARAMS.YEARS, 1, MAXIMUM_YEARS, false);
        if (years !== undefined) {
            actionableParams[INDEPENDENT_PARAMS.YEARS] = years;
        }
        // Kick off chain of dependent parameters
        const passengerCount = this.getCleanQueryParam(DEPENDENT_PARAMS.PASSENGERS, 0, MAXIMUM_PASSENGERS, true);
        if (passengerCount > 0) {
            actionableParams[DEPENDENT_PARAMS.PASSENGERS] = passengerCount;
            const oneOrTwoWay = this.getCleanQueryParam(DEPENDENT_PARAMS.TRIPTYPE, 1, 2, true);
            if (oneOrTwoWay !== undefined) {
                // Only proceed to trip count if trip type is defined
                actionableParams[DEPENDENT_PARAMS.TRIPTYPE] = oneOrTwoWay;
                const tripCount = this.getCleanQueryParam(DEPENDENT_PARAMS.TRIPS, 0, MAXIMUM_TRIPS, false);
                if (tripCount > 0) {
                    actionableParams[DEPENDENT_PARAMS.TRIPS] = tripCount;
                } else {
                    // Apply default 1 trip
                    actionableParams[DEPENDENT_PARAMS.TRIPS] = DEFAULT_TRIPS;
                    // Trip count if present at all had been deleted as invalid. Add the default value
                    this.setTripCountParam(DEFAULT_TRIPS);
                }
                const sectorSlider = document.getElementById(CONTROLS.RANGES.SECTOR);
                const sectorKm = this.getCleanQueryParam(DEPENDENT_PARAMS.SECTORKM, 1, sectorSlider.max, true);
                // We could just use falsiness here, as sectorKm will be > 0 if it's present at all
                if (!sectorKm) {
                    // Use default sector but take no further action - model and profile can't be reliably mapped to buttons
                    actionableParams[DEPENDENT_PARAMS.SECTORKM] = DEFAULT_SECTOR_KM;
                } else {
                    actionableParams[DEPENDENT_PARAMS.SECTORKM] = sectorKm;
                    // There are currently 83 models. Although only a subset would be shown, we want to deal
                    // with the MODELS index value for clarity, rather than the modelButton index value.
                    // If the modelButton subset does not match the sector implied by the modelIndex, we ignore it.
                    // We must NOT try to set the modelButton here, because FPG.replaceModelButtons must fire first.
                    const modelIndex = this.getCleanQueryParam(DEPENDENT_PARAMS.MODEL, 0, 82, true);
                    if (modelIndex !== undefined) {
                        const model = MODELS[modelIndex];
                        if (model !== undefined) {
                            actionableParams[DEPENDENT_PARAMS.MODEL] = { model };
                            // Add profile index if it exists
                            const profileIndex = this.getCleanQueryParam(DEPENDENT_PARAMS.PROFILE, 0, 5, true);
                            if (profileIndex !== undefined) {
                                actionableParams[DEPENDENT_PARAMS.MODEL].profileIndex = profileIndex;
                            }
                            const sectorSlider = document.getElementById(CONTROLS.RANGES.SECTOR);
                            // Allow up to SLIDER_KM_RANGE more kilometres for the trip distance
                            const distanceKm = this.getCleanQueryParam(DEPENDENT_PARAMS.DISTANCEKM, 0, sectorSlider.max * (1 + SLIDER_KM_RANGE), false);
                            if (distanceKm !== undefined) {
                                actionableParams[DEPENDENT_PARAMS.DISTANCEKM] = distanceKm;
                            }
                        }
                    }
                }
            }
        }

        this.logIfDebug(actionableParams[INDEPENDENT_PARAMS.DEBUG], `getValidQueryParams returned ${JSON.stringify(actionableParams)}`);

        return actionableParams;
    }
}
