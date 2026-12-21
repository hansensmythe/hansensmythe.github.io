document.addEventListener('DOMContentLoaded', initialize);
window.addEventListener('load', applyQueryParams);

import { MODELS, KM_PLUS_MINUS } from './publicFlightsData.js';
import {
    MJ_PER_HIROSHIMA,
    MJ_PER_KG_JET_FUEL,
    CO2_PER_KG_JET_FUEL,
    buildLineChart,
    calculateDataSet,
    getDefaultPulseResponseModel,
    getFormattedNumber,
    getTimeToHiroshimaText
} from './flightCharts.js';

// Control constants
const MODEL_BUTTON_NAME = 'model';
const TRIP_TYPE_BUTTON_NAME = 'oneOrTwoWay';
const FLIGHT_PROFILE_BUTTON_NAME = 'flightProfile';
const SLIDER_KM_RANGE = 0.30; // Percent higher or lower for kilometre range
const DEFAULT_SECTOR_KM = 10000;
const MAXIMUM_TRIPS = 50;
const MAXIMUM_PASSENGERS = 10;
const MAXIMUM_YEARS = 10000;
const DEPENDENT_PARAMS = {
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
// Map between query param integer value and tripType button value
const TRIP_TYPES = {
    'oneway': 1,
    'return': 2
};

// Define global document elements populated once DOMContentLoaded fires loadSelectors
let seatsChart = null;
let flightChart = null;
let prm = null;

/**
 * Utility function to set rounded values in sliders at initialization
 * 
 * @param {number} num 
 * @returns {number} rounded to nearest 10
 */
function roundToNearest10(num) {
    return Math.round(num / 10) * 10;
}

/**
 * The target has come from a control on the web page, and sometimes turns up as a string, so we
 * sanitize the input before calculating the minimum and maximum.
 * 
 * @param {number} target - The value in the middle of the range
 * @param {number} plusMinus - The factor to add to or subtract from the target
 * @returns {object} containing min and max values above and below the target
 */
function getRange(target, plusMinus) {
    const numericTarget = parseInt(target);
    let min = numericTarget - plusMinus;
    if (min < 0) {
        min = 0;
    }
    const max = numericTarget + plusMinus;
    return {
        min, max
    };
}

function getSectorRangeString(targetKilometres) {
    const sectorRange = getRange(targetKilometres, KM_PLUS_MINUS);
    return `from ${sectorRange.min} to ${sectorRange.max} km`;
}

/**
 * Utility function to replace radio buttons in a div. Always sets value to the optionString because
 * due to profile filtering we can't trust array index values in display buttons to match the raw data.
 * 
 * @param {string} divId - The target div to populate with radio buttons
 * @param {string} buttonName - Common identifier for all radio buttons within this div
 * @param {string[]} optionStrings - Array of strings to be used as option values
 * @param {boolean} isFirstItemChecked - true if we want the first item checked even if there are many items
 */
function replaceButtons(divId, buttonName, optionStrings, isFirstItemChecked) {
    const buttonDiv = document.getElementById(divId);
    buttonDiv.replaceChildren();
    optionStrings.forEach((optionString, index) => {
        const id = `${buttonName}${index}`;
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = buttonName;
        radio.value = optionString;
        radio.id = id;
        if (optionStrings.length == 1 || index == 0 && isFirstItemChecked) {
            radio.checked = true;
        }

        const label = document.createElement('label');
        label.setAttribute('for', id);
        label.innerHTML = optionString;

        // Create a div for each label and radio button so they are organized vertically
        const innerDiv = document.createElement('div');
        innerDiv.appendChild(radio);
        innerDiv.appendChild(label);
        buttonDiv.appendChild(innerDiv);
    });
}

function replaceModelButtons(modelNames) {
    replaceButtons('modelButtonDiv', MODEL_BUTTON_NAME, modelNames, false);
}

function replaceProfileButtons(flightProfileNames) {
    replaceButtons('flightButtonDiv', FLIGHT_PROFILE_BUTTON_NAME, flightProfileNames, true);
}

/**
 * Given a dropdown list, add options between the initialValue and maxValue, incrementing by 1.
 * Used by passenger count and trip count dropdowns.
 * 
 * @param {string} dropdownId - Identifier of the dropdown to which we'll add options
 * @param {number} initialValue - typically 0 or 1
 * @param {number} maxValue - maximum number to be shown in the dropdown list, probably no more than 50
 */
function populateDropdown(dropdownId, initialValue, maxValue) {
    const dropdown = document.getElementById(dropdownId);
    // Shouldn't need to clear previous options, e.g. dropdown.options.length = 0;
    for (let i = initialValue; i <= maxValue; i++) {
        const option = document.createElement('option');
        option.value = i;
        option.text = i;
        dropdown.appendChild(option);
    }
}

/**
 * Called once the DOM is loaded, but before stylesheets, images, or subframes have finished loading.
 * Adds generic event listeners for inputs and changes to page controls,
 * populates various static elements, and kicks off a default profile display for default size and sector.
 */
function initialize() {
    // Get pulse response model to be used (or modified) to generate charts
    prm = getDefaultPulseResponseModel();
    // Listen for changes to all page elements
    document.getElementById('contents').addEventListener('change', handleChangeEvent);
    document.getElementById('contents').addEventListener('click', handleClickEvent);
    document.getElementById('contents').addEventListener('input', handleInputEvent);
    // Add constants to page
    document.getElementById('mjPerKg').textContent = MJ_PER_KG_JET_FUEL;
    document.getElementById('co2PerKg').textContent = CO2_PER_KG_JET_FUEL;
    document.getElementById('kmRange').textContent = getFormattedNumber(SLIDER_KM_RANGE * 100);

    // Initialize static dropdown lists
    populateDropdown('passengerCountSelector', 0, MAXIMUM_PASSENGERS);
    populateDropdown('tripCountSelector', 1, MAXIMUM_TRIPS);
    // Initialize static sliders (distanceSlider is dynamic based on model and profile)
    document.getElementById('yearsSlider').max = MAXIMUM_YEARS;

    // Initially disable all controls and charts. They're reenabled as the user progresses through the questions.
    hideQuestionElements(8);
    hideChartElements(true);
    hideModelControls(true);

    const minKilometres = roundToNearest10(Math.min(...MODELS.map(model => model.getMinimumKilometres())));
    const maxKilometres = roundToNearest10(Math.max(...MODELS.map(model => model.getMaximumKilometres())));
    const sectorSlider = document.getElementById('sectorSlider');
    sectorSlider.min = minKilometres;
    sectorSlider.max = maxKilometres;
    sectorSlider.defaultValue = DEFAULT_SECTOR_KM;
    const sectorDisplay = document.getElementById('sectorDisplay');
    sectorDisplay.textContent = getSectorRangeString(sectorSlider.value);

    // Load the aircraft models that match the defaults
    const filteredModels = MODELS.filter((model) => model.hasMatchingSector(sectorSlider.value));
    const filteredModelNames = filteredModels.map(filteredModel => filteredModel.name);
    replaceModelButtons(filteredModelNames);
}

/**
 * Called for each element hidden by hideQuestionElements as each question is answered
 * 
 * @param {string} elementId 
 */
function showElement(elementId) {
    document.getElementById(elementId).style.display = 'block';
}

/**
 * Called whenever we need an element hidden
 * 
 * @param {string} elementId 
 */
function hideElement(elementId) {
    document.getElementById(elementId).style.display = 'none';
}

/**
 * Hide question-related page elements, which are revealed one at a time as the previous question is answered.
 * 
 * @param {number} howManyToHide - Number of question elements to hide, from 1 to 5
 */
function hideQuestionElements(howManyToHide) {
    const hidableElementIds = [
        // List elements in reverse order of presentation, so that we can hide from the bottom up
        'whatDistance',
        'howManyYears',
        'flightProfiles',
        'selectedAircraft',
        'aircraftMatches',
        'whatSector',
        'howManyTrips',
        'tripType'
        // We always start with howManyPeople being displayed, so it is never hidden
    ];
    hidableElementIds.forEach((hidableElementId, index) => {
        // e.g. if howManyToHide == 6, index will be 0 to 5 so all will get hidden
        // but if howManyToHide == 3, only hide index 0 to 2
        if (index < howManyToHide) {
            hideElement(hidableElementId);
        }
    });
}

/**
 * Toggle visibility of chart-related page elements depending on whether they're usable.
 * 
 * @param {boolean} isHidden - true to hide elements, false to show them
 */
function hideChartElements(isHidden) {
    const hidableElementIds = [
        'seatsDiv',
        'flightDiv'
    ];
    hidableElementIds.forEach((hidableElementId) => {
        if (isHidden) {
            hideElement(hidableElementId);
        } else {
            showElement(hidableElementId);
        }
    });
}

/**
 * Toggle visibility of model-related page elements depending on whether they're enabled.
 * 
 * @param {boolean} isHidden - true to hide elements, false to show them
 */
function hideModelControls(isHidden) {
    isHidden ? hideElement('modelControls') : showElement('modelControls');
}

/**
 * Find the selected model using the modelName
 * @param {string} modelName - Identifying name of the aircraft model
 * @returns {object} first model in the data with that name (should always be exactly 1)
 */
function findSelectedModel(modelName) {
    return MODELS.find(model => model.name == modelName);
}

function updateFractionDisplays() {
    document.getElementById('biosphereFraction').value = getFormattedNumber(prm.biosphereFraction);
    document.getElementById('geologicalFraction').value = getFormattedNumber(prm.geologicalFraction);
    document.getElementById('biosphereFractionDisplay').textContent = getFormattedNumber(prm.biosphereFraction * 100);
    document.getElementById('deepOceanFractionDisplay').textContent = getFormattedNumber(prm.deepOceanFraction * 100);
    document.getElementById('geologicalFractionDisplay').textContent = getFormattedNumber(prm.geologicalFraction * 100);
}

/**
 * Utility function to get the integer value of a page element using the elementId
 * 
 * @param {string} elementId - Id of the target element
 * @returns {number} integer value of the target element
 */
function getIntegerElementValue(elementId) {
    return parseInt(document.getElementById(elementId).value);
}

/**
 * Used by applyQueryParams.setPassengerCount and handleChangeEvent to set the people query param and show the trip type page element.
 * 
 * @param {number} passengerCount - Number of passengers for which to calculate the impact
 */
function handlePassengerCountChange(passengerCount) {
    // Add or update the param in the URL
    setQueryParam(DEPENDENT_PARAMS.PASSENGERS, passengerCount);
    // If it isn't already displayed, show the next sector
    showElement('tripType');
}

/**
 * Used by applyQueryParams.setTripType and handleChangeEvent to set the triptype query param and show the flights page element.
 * @param {number} oneOrTwoWay - 1 for one-way or 2 for return. No other values allowed or expected
 */
function handleTripTypeChange(oneOrTwoWay) {
    // Add or update the param in the URL
    setQueryParam(DEPENDENT_PARAMS.TRIPTYPE, oneOrTwoWay);
    // If they aren't already displayed, show the next sectors
    showElement('howManyTrips');
    // Since the default number of trips is 1, do all the things we'd do if the user had selected a different number
    handleTripCountChange(1);
}

/**
 * Used by applyQueryParams.setTripCount and handleChangeEvent to set trips and sector query parameters
 * and display the appropriate page elements.
 * 
 * @param {number} tripCount - Number of trips for which to calculate the impact
 */
function handleTripCountChange(tripCount) {
    // Add or update the param in the URL
    setQueryParam(DEPENDENT_PARAMS.TRIPS, tripCount);
    // Since the sector has a default value, it too should be added to the query params
    setQueryParam(DEPENDENT_PARAMS.SECTORKM, getIntegerElementValue('sectorSlider'));
    // If it isn't already displayed, show the next sector
    showElement('whatSector');
    showElement('aircraftMatches');
}

/**
 * Used by applyQueryParams.setSector and handleInputEvent to filter the list of models, preselect a model if there is 
 * only one in the list (and display its profiles), and hide or display various page elements.
 */
function handleSectorChange() {
    // Generate a filtered subset of models that match the kilometres flown.
    const targetKilometres = getIntegerElementValue('sectorSlider');
    const filteredModels = MODELS.filter((model) => model.hasMatchingSector(targetKilometres));
    const filteredModelNames = filteredModels.map(filteredModel => filteredModel.name);
    replaceModelButtons(filteredModelNames);
    showElement('aircraftMatches');
    hideElement('selectedAircraft');

    if (filteredModelNames.length == 1) {
        // The model will already be preselected. Populate flight profiles for the one model
        const selectedModel = findSelectedModel(filteredModelNames[0]);
        const filteredProfileNames = selectedModel.getMatchingSectorProfileNames(targetKilometres);
        showElement('flightProfiles');
        replaceProfileButtons(filteredProfileNames);
        // Recalculate using the first flight profile
        setQueryParam(DEPENDENT_PARAMS.PROFILE, 0);
        recalculateProfile(selectedModel.getProfileFromName(filteredProfileNames[0]));
        writeData();
    } else {
        hideQuestionElements(4);
        replaceProfileButtons([]);
        hideChartElements(true);
    }

    const sectorDisplay = document.getElementById('sectorDisplay');
    sectorDisplay.textContent = getSectorRangeString(targetKilometres);
}

/**
 * Used by applyQueryParams.setModel and handleClickEvent to update model and profile lists.
 * 
 * @param {string} modelName - Name of the selected model, e.g. "Airbus A350-900"
 */
function handleModelSelection(modelName) {
    // Add or update the INDEX of the selected button in the URL
    const modelButtonDiv = document.getElementById('modelButtonDiv');
    const modelButtons = modelButtonDiv.querySelectorAll('input[type="radio"]');
    const selectedModelIndex = [...modelButtons].findIndex(model => model.checked);
    setQueryParam(DEPENDENT_PARAMS.MODEL, selectedModelIndex);
    // We have no further dependent query parameters to delete

    const selectedModel = findSelectedModel(modelName);
    const selectedAircraft = document.getElementById('selectedAircraft');
    selectedAircraft.textContent = `Your selected aircraft: ${selectedModel.name}`;
    // We may be in the process of selecting a specific model from a sector-filtered list
    // so we should only get the flight profiles that match current values.
    const flightProfileNames = selectedModel.getMatchingSectorProfileNames(getIntegerElementValue('sectorSlider'));
    // Once selected, we don't need to see the list again
    hideElement('aircraftMatches');
    showElement('selectedAircraft');
    showElement('flightProfiles');
    showElement('whatDistance');
    showElement('howManyYears');
    replaceProfileButtons(flightProfileNames);
    // Recalculate using the default first flight profile
    recalculateProfile(selectedModel.getProfileFromName(flightProfileNames[0]));
}

/**
 * Used by applyQueryParams.setProfile and handleChangeEvent to update profile value.
 * 
 * @param {string} profileName - Name of the selected flight profile, e.g. "Long Haul (318 seats)"
 */
function handleProfileSelection(profileName) {
    // We have selected a flight profile. Go back and find the model to which it applied.
    const selectedModel = findSelectedModel(getSelectedButtonValue(MODEL_BUTTON_NAME));
    // From the currently selected model, load the flight profile matching the target.
    // We cannot trust indexing from raw data, as the buttons may be filtered.
    const selectedProfile = selectedModel.getProfileFromName(profileName);
    recalculateProfile(selectedProfile);
}

/**
 * Update URL to include a query parameters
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

/**
 * Remove a set of dependent query parameters from the URL. Query parameters are chained and dependent upon the existence
 * of other query parameters higher up the chain, in order: 'distance' (km of travel), 'profile' (profile index),
 * 'model' (model index), 'sector' (sector km), 'flights' (number of flights), and 'people' (passenger count)
 * 
 * @param {number} paramCount - Number of query parameters to remove, e.g. 2 would remove 'years' and 'distance'
 */
function removeQueryParams(paramCount) {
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
 * Called once the window is loaded and all document initialization, CSS, etc. has been applied
 */
function applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    // Set independent parameters
    setYears();
    // Kick off chain of dependent parameters
    setPassengerCount();
    // Recalculate to ensure values have been updated
    writeData();

    function setYears() {
        const years = getCleanQueryParam(INDEPENDENT_PARAMS.YEARS, 1, MAXIMUM_YEARS, false);
        if (years !== undefined) {
            const yearsRange = document.getElementById('yearsSlider');
            yearsRange.value = years;
            const yearsDisplay = document.getElementById('yearsDisplay');
            yearsDisplay.textContent = years;
        }
    }

    function setPassengerCount() {
        const passengerCount = getCleanQueryParam(DEPENDENT_PARAMS.PASSENGERS, 0, MAXIMUM_PASSENGERS, true);
        if (passengerCount !== undefined) {
            const select = document.getElementById('passengerCountSelector');
            select.value = passengerCount;

            // Only proceed to trip type if passengerCount > 0
            if (passengerCount > 0) {
                handlePassengerCountChange(passengerCount);
                setTripType();
            }
        }
    }

    function setTripType() {
        const oneOrTwoWay = getCleanQueryParam(DEPENDENT_PARAMS.TRIPTYPE, 1, 2, true);
        if (oneOrTwoWay !== undefined) {
            const matchingRadioId = oneOrTwoWay == 2 ? 'return' : 'oneway';
            document.querySelector(`input[name="oneOrTwoWay"][value="${matchingRadioId}"]`).checked = true;

            // Only proceed to trip count if trip type is defined
            handleTripTypeChange(oneOrTwoWay);
            setTripCount();
        }
    }

    function setTripCount() {
        const tripCount = getCleanQueryParam(DEPENDENT_PARAMS.TRIPS, 0, MAXIMUM_TRIPS, true);
        if (tripCount !== undefined) {
            const select = document.getElementById('tripCountSelector');
            select.value = tripCount;

            // Only proceed to sector selection if tripCount > 0
            if (tripCount > 0) {
                handleTripCountChange(tripCount);
                setSector();
            }
        }
    }

    function setSector() {
        const sectorSlider = document.getElementById('sectorSlider');
        // Maximum slider value is calculated in initialization based on the model with the longest sector
        const sectorKm = getCleanQueryParam(DEPENDENT_PARAMS.SECTORKM, 1, sectorSlider.max, true);
        // We could just use falsiness here, as sectorKm will be > 0 if it's present at all
        if (sectorKm) {
            sectorSlider.value = sectorKm;
            handleSectorChange();

            // Dispatching an input event will display and update the model names.
            // Given a sector, we don't need to know the names of the aircraft displayed,
            // only the index number of the checked button.
            setModel();
        }
    }

    function setModel() {
         // There are currently 83 models, but only a subset would ever be shown, based on sector
        const modelIndex = getCleanQueryParam(DEPENDENT_PARAMS.MODEL, 0, 82, true);
        if (modelIndex !== undefined) {
            const modelButtonDiv = document.getElementById('modelButtonDiv');
            const modelButtons = modelButtonDiv.querySelectorAll('input[type="radio"]');
            if (modelIndex < modelButtons.length) {
                modelButtons[modelIndex].checked = true;
                handleModelSelection(modelButtons[modelIndex].value);

                setProfile();
            }
        }
    }

    function setProfile() {
        // No model has more than four profiles
        const profileIndex = getCleanQueryParam(DEPENDENT_PARAMS.PROFILE, 0, 3, true);
        if (profileIndex !== undefined) {
            const profileButtonDiv = document.getElementById('flightButtonDiv');
            const profileButtons = profileButtonDiv.querySelectorAll('input[type="radio"]');
            if (profileIndex < profileButtons.length) {
                profileButtons[profileIndex].checked = true;
                handleProfileSelection(profileButtons[profileIndex].value);

                setDistance();
            }
        }
    }

    function setDistance() {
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
 * For every control, listen for a 'change' event and fire the appropriate function to update values.
 * 
 * @param {object} event - The object describing the changed element on the page
 */
function handleChangeEvent(event) {
    // For radio buttons we can use the 'name' attribute to recognize the event, because each button has a different ID.
    // However, dropdowns and sliders don't have or need a 'name' because their 'id' works to identify them.
    if (event.target.id == 'passengerCountSelector') {
        if (event.target.value == 0) {
            // Reset everything
            removeQueryParams(8);
            hideQuestionElements(8);
            hideChartElements(true);
        } else {
            handlePassengerCountChange(event.target.value);
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.name == TRIP_TYPE_BUTTON_NAME) {
        handleTripTypeChange(event.target.value);
        // Update the query parameter
        setQueryParam(DEPENDENT_PARAMS.TRIPTYPE, TRIP_TYPES[event.target.value]);
        writeData();
    } else if (event.target.id == 'tripCountSelector') {
        if (event.target.value == 0) {
            // Remove this and its dependent parameters
            removeQueryParams(6);
            // Reset everything but this question
            hideQuestionElements(6);
            hideChartElements(true);
        } else {
            handleTripCountChange(event.target.value);
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.name == FLIGHT_PROFILE_BUTTON_NAME) {
        handleProfileSelection(event.target.value);
        // Add or update the INDEX of the selected button in the URL
        const flightButtonDiv = document.getElementById('flightButtonDiv');
        const profileButtons = flightButtonDiv.querySelectorAll('input[type="radio"]');
        const selectedProfileIndex = [...profileButtons].findIndex(profile => profile.checked);
        setQueryParam(DEPENDENT_PARAMS.PROFILE, selectedProfileIndex);
        writeData();
    } else if (event.target.id == 'distanceSlider') {
        // Add or update the param in the URL
        setQueryParam(DEPENDENT_PARAMS.DISTANCEKM, event.target.value);
        writeData();
    } else if (event.target.id == 'yearsSlider') {
        // Add or update the param in the URL
        setQueryParam(INDEPENDENT_PARAMS.YEARS, event.target.value);
        writeData();
    } else if (event.target.id == 'enableModelControls') {
        hideModelControls(!event.target.checked);
    } else if (event.target.id == 'biosphereFraction' ||
        event.target.id == 'geologicalFraction' ||
        event.target.id == 'biosphereYears' ||
        event.target.id == 'deepOceanYears' ||
        event.target.id == 'geologicalYears' ||
        event.target.id == 'tripCountSelector' ||
        event.target.id == 'passengerCountSelector' ||
        event.target.id == 'radiativeForcing' ||
        event.target.id == 'carbonIntensity') {
        writeData();
    }
}

function handleClickEvent(event) {
    if (event.target.id == 'tripCountSelector') {
        // The flight count has been clicked but has not changed. Count it as a selection
        if (event.target.value == 0) {
            // Reset everything but this question
            hideQuestionElements(6);
        } else {
            showElement('whatSector');
            showElement('aircraftMatches');
            hideElement('selectedAircraft');
        }
    } else if (event.target.name == MODEL_BUTTON_NAME) {
        // This is a click event rather than a change event so that the following scenario is handled:
        // - user selects people, number of flights, trip length, aircraft
        // - user then selects 0 flights, then 1 flight so that aircraftMatches is hidden, then clicks sectorSlider
        // At this point list of aircraft is shown with previously selected aircraft selected. The user should be
        // able to click on the existing selection or change to another one, and get the same functionality.
        handleModelSelection(event.target.value);
        setQueryParam(DEPENDENT_PARAMS.PROFILE, 0);
        writeData();
    }
}

/**
 * For every control, listen for an 'input' event and fire the appropriate function to update values.
 * 
 * @param {object} event - The object describing the input element on the page
 */
function handleInputEvent(event) {
    if (event.target.id == 'sectorSlider') {
        // Add or update the param in the URL
        setQueryParam(DEPENDENT_PARAMS.SECTORKM, event.target.value);
        handleSectorChange();
    } else if (event.target.id == 'distanceSlider') {
        const distanceDisplay = document.getElementById('distanceDisplay');
        distanceDisplay.textContent = event.target.value;
    } else if (event.target.id == 'yearsSlider') {
        const yearsDisplay = document.getElementById('yearsDisplay');
        yearsDisplay.textContent = event.target.value;
    } else if (event.target.id == 'radiativeForcing') {
        const radiativeForcingDisplay = document.getElementById('radiativeForcingDisplay');
        radiativeForcingDisplay.textContent = event.target.value;
        prm.setRadiativeForcingDays(event.target.value);
    } else if (event.target.id == 'carbonIntensity') {
        const carbonIntensityDisplay = document.getElementById('carbonIntensityDisplay');
        carbonIntensityDisplay.textContent = event.target.value;
        prm.setKgCO2ePerMJ(event.target.value);
    } else if (event.target.id == 'biosphereFraction') {
        prm.setBiosphereFraction(parseFloat(event.target.value));
        updateFractionDisplays();
    } else if (event.target.id == 'geologicalFraction') {
        prm.setGeologicalFraction(parseFloat(event.target.value));
        updateFractionDisplays();
    } else if (event.target.id == 'biosphereYears') {
        prm.setBiosphereAnnualReduction(parseFloat(event.target.value));
        document.getElementById('biosphereYearsDisplay').textContent = event.target.value;
    } else if (event.target.id == 'deepOceanYears') {
        prm.setDeepOceanAnnualReduction(parseFloat(event.target.value));
        document.getElementById('deepOceanYearsDisplay').textContent = event.target.value;
    } else if (event.target.id == 'geologicalYears') {
        prm.setGeologicalAnnualReduction(parseFloat(event.target.value));
        document.getElementById('geologicalYearsDisplay').textContent = event.target.value;
    }

    // We don't need to listen for 'input' events from any other controls, so no 'else' is needed here
}

// Convenience function for writeData. Used for tripType, models, and flight profiles.
// Returns undefined if no button had been checked, so calling methods can tell when to bail out.
function getSelectedButtonValue(buttonName) {
    // Note that if a model has not been selected, but the user starts playing with the other controls,
    // change events will get generated that will try to recalculate things, but we won't find a value.
    const queryResult = document.querySelector(`input[name="${buttonName}"]:checked`);
    if (queryResult) {
        return queryResult.value;
    } else {
        return undefined;
    }
}

/**
 * Called when a model or flight configuration is changed. Recalculates the distance using default kilometres
 * for the selected profile, displays chart elements, then redisplays all the new data.
 * 
 * @param {FlightProfile} selectedProfile - A single flight profile object
 */
function recalculateProfile(selectedProfile) {
    // Reenable optional controls
    hideChartElements(false);

    // Recalculating the profile requires setting the distance slider's initial value and range.
    // If the user moves the slider, the min and max won't change, but we'll need to recalculate all the distance-related values.
    const distanceSlider = document.getElementById('distanceSlider');
    const min = selectedProfile.kilometres * (1 - SLIDER_KM_RANGE);
    const max = selectedProfile.kilometres * (1 + SLIDER_KM_RANGE);
    distanceSlider.min = min.toFixed(0);
    distanceSlider.max = max.toFixed(0);
    distanceSlider.value = selectedProfile.kilometres;
    const distanceDisplay = document.getElementById('distanceDisplay');
    distanceDisplay.innerText = selectedProfile.kilometres;
}

/**
* Calculates the kilograms of fuel burned overall and just the share for the given number of passengers,
* then derives all other reported values to insert into the data and chart.
*/
function writeData() {
    const modelName = getSelectedButtonValue(MODEL_BUTTON_NAME);
    if (!modelName) {
        // The user is playing with other controls before the model has been chosen. Ignore.
    } else {
        const yearsToRender = getIntegerElementValue('yearsSlider');
        const kilometres = getIntegerElementValue('distanceSlider');
        const tripType = TRIP_TYPES[getSelectedButtonValue(TRIP_TYPE_BUTTON_NAME)];
        const tripCount = getIntegerElementValue('tripCountSelector');
        const passengerCount = getIntegerElementValue('passengerCountSelector');
        const selectedModel = findSelectedModel(modelName);
        const selectedProfileName = getSelectedButtonValue(FLIGHT_PROFILE_BUTTON_NAME);
        const selectedProfile = selectedModel.getProfileFromName(selectedProfileName);
        // Multiply the distance if there's more than one flight to model
        const kgBurnedFuel = selectedProfile.burn * kilometres * tripType * tripCount;

        // Calculate the seat data
        const kgSeatsBurnedFuel = kgBurnedFuel / selectedProfile.seats * passengerCount;

        const seatsText = passengerCount == 1 ? 'Your seat' : `Your ${passengerCount} seats`;
        const seatsDataSet = calculateDataSet(prm, kgSeatsBurnedFuel, yearsToRender, `${seatsText} on ${selectedModel.name}`);
        writeSeatsData(seatsDataSet, selectedProfile.seats);
        seatsChart = buildLineChart(seatsChart, 'SeatsChart', seatsDataSet);

        const flightDataSet = calculateDataSet(prm, kgBurnedFuel, yearsToRender, `${modelName} - ${selectedProfile.name}`);
        writeFlightData(flightDataSet, selectedProfile.burn);
        flightChart = buildLineChart(flightChart, 'FlightChart', flightDataSet);
    }
}

/**
 * Populate the values on the page for just your seats.
 * 
 * @param {number} kgBurnedFuel  - kilograms of fuel burned for this flight (or multiple flights)
 * @param {number} burnedMegajoules - Amount of heat generated from this flight
 * @param {number} totalMegajoules - Derived from multiplying burnedMegajoules by ratio between burned CO2 and total CO2
 * @param {number} yearsToRender - value of the yearsSlider that got passed into calculateDataSet
 * @param {number} yearsTo1Hiroshima - number of years until the flight generates one Hiroshima's warming, or undefined if past yearsToRender
 * @param {number} seatsCount - Total number of seats on the plane
 */
function writeSeatsData({ kgBurnedFuel, burnedMegajoules, totalMegajoules, yearsToRender, yearsTo1Hiroshima }, seatsCount) {
    const tripCount = getIntegerElementValue('tripCountSelector');
    const passengerCount = getIntegerElementValue('passengerCountSelector');
    // For the title we could have included labelText ("Your seat" or "Your x seats")
    // except for the apostrophe! Build title from scratch:
    const titleText = `Your ${passengerCount == 1 ? "seat's" : passengerCount + " seats'"} ${getFormattedNumber(passengerCount / seatsCount * 100)}% share of ${tripCount > 1 ? tripCount + ' flights' : 'the flight'}`;
    document.getElementById('seatsTitle').innerText = titleText;
    document.getElementById('seatsBurnedFuel').innerText = `${getFormattedNumber(kgBurnedFuel)} kg`;

    const seatsBurnedCO2 = Math.round(kgBurnedFuel * CO2_PER_KG_JET_FUEL);
    document.getElementById('seatsBurnedCO2').innerText = `${getFormattedNumber(seatsBurnedCO2)} kg`;

    const seatsTotalCO2 = Math.round(burnedMegajoules * prm.kgCO2ePerMJ);
    document.getElementById('seatsTotalCO2').innerText = `${getFormattedNumber(seatsTotalCO2)} kg`;

    const percentSeatsHiroshima = totalMegajoules / MJ_PER_HIROSHIMA * 100;
    document.getElementById('seatsImmediateHeat').innerText = `${getFormattedNumber(percentSeatsHiroshima)}%`;

    document.getElementById('seatsGreenhouseHeat').innerText = getTimeToHiroshimaText(
        prm.radiativeForcingYears, totalMegajoules, yearsToRender, yearsTo1Hiroshima);
}

/**
 * Populate the flight-specific values on the page
 * 
 * @param {number} kgBurnedFuel  - kilograms of fuel burned for this flight (or multiple flights)
 * @param {number} burnedMegajoules - Amount of heat generated from this flight
 * @param {number} totalMegajoules - Derived from multiplying burnedMegajoules by ratio between burned CO2 and total CO2
 * @param {number} yearsToRender - value of the yearsSlider that got passed into calculateDataSet
 * @param {number} yearsTo1Hiroshima - number of years until the flight generates one Hiroshima's warming, or undefined if past yearsToRender
 * @param {number} burn - Rate of fuel burning for this flight profile, in kg/km
 */
function writeFlightData({ kgBurnedFuel, burnedMegajoules, totalMegajoules, yearsToRender, yearsTo1Hiroshima }, burn) {
    const tripCount = getIntegerElementValue('tripCountSelector');
    // For the title we could have included labelText e.g. "Boeing 787-9 - Long Haul (304 seats)"
    // but the title is simpler just dealing with tripCount
    const titleText = `Cumulative impact of ${tripCount > 1 ? 'these ' + tripCount + ' flights' : 'this flight'}`;
    document.getElementById('flightTitle').innerText = titleText;
    document.getElementById('burn').innerText = burn;
    document.getElementById('flightBurnedFuel').innerText = `${getFormattedNumber(kgBurnedFuel)} kg`;

    const burnedCO2 = Math.round(kgBurnedFuel * CO2_PER_KG_JET_FUEL);
    document.getElementById('flightBurnedCO2').innerText = `${getFormattedNumber(burnedCO2)} kg`;

    // totalMegajoules = burnedMegajoules * burnToTotalRatio;
    // Calculate the total lifecycle CO2 for oil sands jet fuel
    const totalCO2 = Math.round(burnedMegajoules * prm.kgCO2ePerMJ);
    document.getElementById('flightTotalCO2').innerText = `${getFormattedNumber(totalCO2)} kg`;

    const percentContextHiroshima = totalMegajoules / MJ_PER_HIROSHIMA * 100;
    document.getElementById('flightImmediateHeat').innerText = `${getFormattedNumber(percentContextHiroshima)}%`;

    document.getElementById('flightGreenhouseHeat').innerText = getTimeToHiroshimaText(
        prm.radiativeForcingYears, totalMegajoules, yearsToRender, yearsTo1Hiroshima);
}
