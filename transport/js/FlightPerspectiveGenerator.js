document.addEventListener('DOMContentLoaded', initialize);
window.addEventListener('load', handleQueryParameters);

import { MODELS } from './publicFlightsData.js';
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
import { 
    DEPENDENT_PARAMS,
    INDEPENDENT_PARAMS,
    MODEL_BUTTON_NAME,
    FLIGHT_PROFILE_BUTTON_NAME,
    SLIDER_KM_RANGE,
    getValidQueryParams,
    removeQueryParams,
    setPassengerCountParam,
    setTripTypeParam,
    setTripCountParam,
    setSectorKmParam,
    setProfileParam,
    setModelParam,
    setDistanceKmParam,
    setYearsParam
} from './ParamHandler.js';
import {
    getSelectedButtonValue,
    initializeStaticControls,
    replaceModelButtons,
    replaceProfileButtons
} from './ControlHandler.js'

// Control constants
const TRIP_TYPE_BUTTON_NAME = 'oneOrTwoWay';
// Map between query param integer value and tripType button value
const TRIP_TYPES = {
    'oneway': 1,
    'return': 2
};
const SECTOR_RANGES = [
    { name: 'Commuter', min: 0, max: 751},
    { name: 'Regional', min: 752, max: 1584},
    { name: 'Short Haul', min: 1585, max: 2722},
    { name: 'Medium Haul', min: 2723, max: 7455},
    { name: 'Long Haul', min: 7456, max: Number.MAX_SAFE_INTEGER},
];

// Define global document elements populated once DOMContentLoaded fires loadSelectors
let seatsChart = null;
let flightChart = null;
let prm = null;
let isDebug = false;

function getSectorRangeString(targetKilometres) {
    return SECTOR_RANGES.find(sector => sector.min <= targetKilometres && sector.max >= targetKilometres).name;
}

function logIfDebug(msg, opt) {
    if (isDebug) {
        console.log(msg, opt);
    }
}

/**
 * Called once the DOM is loaded, but before stylesheets, images, or subframes have finished loading.
 * Adds generic event listeners for inputs and changes to page controls,
 * populates various static elements, and kicks off a default profile display for default size and sector.
 */
function initialize() {
    isDebug = new URLSearchParams(window.location.search).get(INDEPENDENT_PARAMS.DEBUG) === 'true';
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
    initializeStaticControls();

    // Initially disable all controls and charts. They're reenabled as the user progresses through the questions.
    hideQuestionElements(8);
    hideChartElements(true);
    hideModelControls(true);
}

/**
 * Called once the window is loaded and document initialization, CSS, etc. have been applied.
 * Gets actionable params and applies each param to the relevant control. We do not set query
 * parameters here because the data direction is query param -> set page control -> handleXChange.
 * We should only set query parameters in an Event handler where the data direction is in the
 * other direction, i.e. page control change -> set query param -> handleXChange
 */
function handleQueryParameters() {
    const actionableParams = getValidQueryParams();
    // Define functions to update controls from query parameters. Note that we should not dispatchEvent from here
    // (and therefore cause handleChangeEvent to fire) because Events happen upon user changing a control, and 
    // those events will update query parameters. Instead, both this function and the various event controllers
    // call the same function at a point after both control and query params have been brought into agreement.
    const paramHandlers = {
        [DEPENDENT_PARAMS.PASSENGERS]: function(passengerCount) {
            // Pass the query param value into the selector
            const select = document.getElementById('passengerCountSelector');
            select.value = passengerCount;
            logIfDebug(`Updated passenger count control from query parameter: ${passengerCount}`);
            handlePassengerCountChange();
        },
        [DEPENDENT_PARAMS.TRIPTYPE]: function(tripType) {
            const matchingRadioId = tripType == 2 ? 'return' : 'oneway';
            document.querySelector(`input[name="oneOrTwoWay"][value="${matchingRadioId}"]`).checked = true;
            logIfDebug(`Updated trip type control from query parameter: ${tripType}`);
            handleTripTypeChange();
        },
        [DEPENDENT_PARAMS.TRIPS]: function(tripCount) {
            const select = document.getElementById('tripCountSelector');
            select.value = tripCount;
            logIfDebug(`Updated trip count control from query parameter: ${tripCount}`);
            handleTripCountChange();
        },
        [DEPENDENT_PARAMS.SECTORKM]: function(sectorKm) {
            const sectorSlider = document.getElementById('sectorSlider');
            sectorSlider.value = sectorKm;
            logIfDebug(`Updated sector control from query parameter: ${sectorKm} km`);
            // Update the sector display, then load the aircraft models that match the query parameter or default value
            handleSectorChange();
        },
        [DEPENDENT_PARAMS.MODEL]: function({ model, profileIndex }) {
            // Apply the query parameter value to the matching model button
            const selectedModelButton = document.querySelector(`input[name="${MODEL_BUTTON_NAME}"][value="${model.name}"]`);
            if (selectedModelButton) {
                selectedModelButton.checked = true;
                logIfDebug(`Checked model button from query parameter: ${model.name}`);
            }
            // handleModelSelection will repopulate profile buttons and select the default first one
            if (handleModelSelection(model) && profileIndex != undefined) {
                // Check corresponding profile button
                const selectedProfile = model.flightProfiles[profileIndex];
                if (selectedProfile) {
                    const matchingButton = document.querySelector(`input[name="${FLIGHT_PROFILE_BUTTON_NAME}"][value="${selectedProfile.name}"]`);
                    if (matchingButton) {
                        matchingButton.checked = true;
                        logIfDebug(`Checked profile button ${selectedProfile.name} from query parameter: ${profileIndex}`);
                        handleProfileSelection(model, profileIndex);
                    } else {
                        // May happen if URL sector does not match URL model
                        logIfDebug(`Failed to find button matching selected ${model.name} profile ${selectedProfile.name}`);
                    }
                } else {
                    // Should never happen
                    logIfDebug(`Failed to find profile for model ${model.name} matching index ${profileIndex}`);
                }
            }
        },
        [DEPENDENT_PARAMS.DISTANCEKM]: function(distanceKm) {
            const distanceRange = document.getElementById('distanceSlider');
            distanceRange.value = distanceKm;
            logIfDebug(`Updated distance range control from query parameter: ${distanceKm}`);
            // An explicit distance should now override any previous recalculateProfile that set sector and distance from profile km
            const sectorDisplay = document.getElementById('sectorDisplay');
            sectorDisplay.textContent = getSectorRangeString(distanceKm);
            setSectorKmParam(distanceKm);
            // recalculateProfile etc. may have overwritten the original distance param when loading model and profile.
            // Return the value to its original state
            setDistanceKmParam(distanceKm);
            handleDistanceChange(distanceKm);
            // Update the sector display to match the distanceKm
            overrideSectorKm(distanceKm);
            writeData();
        },
        [INDEPENDENT_PARAMS.YEARS]: function(years) {
            const yearsRange = document.getElementById('yearsSlider');
            yearsRange.value = years;
            logIfDebug(`Updated years control from query parameter: ${years}`);
            handleYearsChange(years);
            writeData();
        }
    };
    // For each actionable param, call its handler
    Object.entries(actionableParams).map(([key, value]) => [
        key,
        paramHandlers[key] ? paramHandlers[key](value) : undefined
    ])

    writeData();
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
 * 
 * @param {string} modelName - Identifying name of the aircraft model
 * @returns {object} first model in the data with that name (should always be exactly 1)
 */
function findSelectedModel(modelName) {
    return MODELS.find(model => model.name == modelName);
}

/**
 * Find the index of the model from the modelName
 * 
 * @param {string} modelName - Identifying name of the aircraft model
 * @returns {number} index of matching model, if it exists
 */
function findSelectedModelIndex(modelName) {
    return MODELS.findIndex(model => model.name == modelName);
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
 * Used by applyQueryParams and handleChangeEvent to display the trip type page element.
 */
function handlePassengerCountChange() {
    // If it isn't already displayed, show the next sector
    showElement('tripType');
}

/**
 * Used by applyQueryParams and handleChangeEvent to display the trip count page element.
 */
function handleTripTypeChange() {
    // If they aren't already displayed, show the next sectors
    showElement('howManyTrips');
    handleTripCountChange();
}

/**
 * Used by applyQueryParams and handleChangeEvent to display the sector and aircraft page elements.
 */
function handleTripCountChange() {
    // If it isn't already displayed, show the next sector
    showElement('whatSector');
    showElement('aircraftMatches');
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
        logIfDebug(`handleChangeEvent passenger count=${event.target.value}`);
        if (event.target.value == 0) {
            // Reset everything
            removeQueryParams(8, isDebug);
            hideQuestionElements(8);
            hideChartElements(true);
        } else {
            // Add or update the param in the URL
            setPassengerCountParam(event.target.value, isDebug);
            handlePassengerCountChange();
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.name == TRIP_TYPE_BUTTON_NAME) {
        logIfDebug(`handleChangeEvent trip type=${event.target.value}`);
        // Add or update the param in the URL
        setTripTypeParam(TRIP_TYPES[event.target.value], isDebug);
        handleTripTypeChange(event.target.value);
        writeData();
    } else if (event.target.id == 'tripCountSelector') {
        logIfDebug(`handleChangeEvent trip count=${event.target.value}`);
        if (event.target.value == 0) {
            // Remove this and its dependent parameters
            removeQueryParams(6, isDebug);
            // Reset everything but this question
            hideQuestionElements(6);
            hideChartElements(true);
        } else {
            // Add or update the param in the URL
            setTripCountParam(event.target.value, isDebug);
            handleTripCountChange();
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.id == 'sectorSlider') {
        logIfDebug(`handleChangeEvent sectorKm=${event.target.value}`);
        // We will have updated the model buttons and sectorDisplay in handleInputEvent. Now that we have a new stable value,
        // update the page elements' visibility and update the query parameters to match
        showElement('aircraftMatches');
        hideElement('selectedAircraft');
        hideQuestionElements(4);
        // Remove model, profile, and distance query params, as the model list has just been changed
        removeQueryParams(2, isDebug);
        // Add or update the param in the URL
        setSectorKmParam(event.target.value, isDebug);
        // No point calling replaceProfileButtons because we just hid that element
        hideChartElements(true);
    } else if (event.target.name == FLIGHT_PROFILE_BUTTON_NAME) {
        logIfDebug(`handleChangeEvent flight profile=${event.target.value}`);
        const modelName = getSelectedButtonValue(MODEL_BUTTON_NAME);
        if (modelName) {
            const model = findSelectedModel(modelName);
            const profileIndex = model.getProfileIndexFromName(event.target.value);
            // Add or update the param in the URL
            setProfileParam(profileIndex, isDebug);
            handleProfileSelection(model, profileIndex);
            writeData();
        }
    } else if (event.target.id == 'distanceSlider') {
        logIfDebug(`handleChangeEvent distance=${event.target.value}`);
        // Add or update the param in the URL
        setDistanceKmParam(event.target.value, isDebug);
        writeData();
    } else if (event.target.id == 'yearsSlider') {
        logIfDebug(`handleChangeEvent years=${event.target.value}`);
        // Add or update the param in the URL
        setYearsParam(event.target.value, isDebug);
        writeData();
    } else if (event.target.id == 'enableModelControls') {
        logIfDebug(`handleChangeEvent model controls=${event.target.value}`);
        hideModelControls(!event.target.checked);
    } else if (event.target.id == 'biosphereFraction' ||
        event.target.id == 'geologicalFraction' ||
        event.target.id == 'biosphereYears' ||
        event.target.id == 'deepOceanYears' ||
        event.target.id == 'geologicalYears' ||
        event.target.id == 'radiativeForcing' ||
        event.target.id == 'carbonIntensity') {
        logIfDebug(`handleChangeEvent model control ${event.target.id}=${event.target.value}`);
        writeData();
    }
}

/**
 * Used by applyQueryParams and handleClickEvent to update model and profile lists.
 * 
 * @param {object} model - The selected model
 * @returns {boolean} true if a matching model button was found and selected, otherwise false
 */
function handleModelSelection(model) {
    // This section must occur after handleSectorChange has replaced the model buttons 
    const selectedModelButton = document.querySelector(`input[name="${MODEL_BUTTON_NAME}"][value="${model.name}"]`);
    if (selectedModelButton) {
        selectedModelButton.checked = true;

        const selectedAircraft = document.getElementById('selectedAircraft');
        selectedAircraft.textContent = `Your selected aircraft: ${model.name}`;
        // Once selected, we don't need to see the list again
        hideElement('aircraftMatches');
        showElement('selectedAircraft');
        showElement('flightProfiles');
        showElement('whatDistance');
        showElement('howManyYears');
        replaceProfileButtons(model, isDebug);
        // Recalculate using the default first flight profile
        recalculateProfile(model.flightProfiles[0]);
    } else {
        logIfDebug(`handleChangeEvent ${event.target.id || event.target.name}=${event.target.value}`);
        // Remove model, profile, and distance query params, as the model list has been changed
        removeQueryParams(2, isDebug);
    }

    return !!selectedModelButton;
}

/**
 * Used by applyQueryParams and handleClickEvent to update model and profile lists.
 * 
 * @param {object} model - The selected model
 * @param {number} profileIndex - The index of the selected flight profile from the selected model
 */
function handleProfileSelection(model, profileIndex) {
    // This section must occur only after handleModelSelection has replaced the profile buttons.
    recalculateProfile(model.flightProfiles[profileIndex]);
}

/**
 * Update the distance display to match the new distanceKm value.
 * Called from handleInputEvent after the distanceSlider has been moved, or in recalculateProfile after a new
 * profile has been selected, or upon loading the page where the distance query parameter has been read.
 * 
 * @param {number} distanceKm - Fine tuned distance value for selected model and flight profile
 */
function handleDistanceChange(distanceKm) {
    const distanceDisplay = document.getElementById('distanceDisplay');
    distanceDisplay.textContent = distanceKm;
}

/**
 * Update the years display to match the new years value.
 * Called from handleInputEvent after the yearsSlider has been moved, or in recalculateProfile after a new
 * profile has been selected, or upon loading the page where the distance query parameter has been read.
 * 
 * @param {number} distanceKm - Fine tuned distance value for selected model and flight profile
 */
function handleYearsChange(years) {
    const yearsDisplay = document.getElementById('yearsDisplay');
    yearsDisplay.textContent = years;
}

function handleClickEvent(event) {
    if (event.target.id == 'tripCountSelector') {
        logIfDebug(`handleClickEvent trip count=${event.target.value}`);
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
        logIfDebug(`handleClickEvent model=${event.target.value}`);
        // This is a click event rather than a change event so that the following scenario is handled:
        // - user selects people, number of flights, trip length, aircraft
        // - user then selects 0 flights, then 1 flight so that aircraftMatches is hidden, then clicks sectorSlider
        // At this point list of aircraft is shown with previously selected aircraft selected. The user should be
        // able to click on the existing selection or change to another one, and get the same functionality.
        // Look up the model matching the target name.
        const selectedModel = findSelectedModel(event.target.value);
        // Add or update the absolute index of the selected model in the URL
        setModelParam(findSelectedModelIndex(selectedModel.name), isDebug);
        // Update the profiles and change page element visibility accordingly
        if (handleModelSelection(selectedModel)) {
            // Since model has changed, use the first profile
            setProfileParam(0, isDebug);
            writeData();
        }
    }
}

/**
 * Used by applyQueryParams and handleInputEvent to filter the list of models and hide or display various page elements.
 */
function handleSectorChange() {
    // Generate a filtered subset of models that match the kilometres flown.
    const targetKilometres = getIntegerElementValue('sectorSlider');
    const sectorDisplay = document.getElementById('sectorDisplay');
    sectorDisplay.textContent = getSectorRangeString(targetKilometres);

    replaceModelButtons(targetKilometres, isDebug);
}

/**
 * For every control, listen for an 'input' event and fire the appropriate function to update values.
 * 
 * @param {object} event - The object describing the input element on the page
 */
function handleInputEvent(event) {
    if (event.target.id == 'sectorSlider') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        handleSectorChange();
    } else if (event.target.id == 'distanceSlider') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        handleDistanceChange(event.target.value);
        setDistanceKmParam(event.target.value, isDebug);
        // Don't bother to writeData here - we're only updating the display.
        // However, we do writeData when handling distanceSlider in handleChangeEvent.
    } else if (event.target.id == 'yearsSlider') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        handleYearsChange(event.target.value);
        // Don't bother to writeData here - we're only updating the display.
        // However, we do writeData when handling yearsSlider in handleChangeEvent.
    } else if (event.target.id == 'radiativeForcing') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        const radiativeForcingDisplay = document.getElementById('radiativeForcingDisplay');
        radiativeForcingDisplay.textContent = event.target.value;
        prm.setRadiativeForcingDays(event.target.value);
    } else if (event.target.id == 'carbonIntensity') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        const carbonIntensityDisplay = document.getElementById('carbonIntensityDisplay');
        carbonIntensityDisplay.textContent = event.target.value;
        prm.setKgCO2ePerMJ(event.target.value);
    } else if (event.target.id == 'biosphereFraction') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setBiosphereFraction(parseFloat(event.target.value));
        updateFractionDisplays();
    } else if (event.target.id == 'geologicalFraction') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setGeologicalFraction(parseFloat(event.target.value));
        updateFractionDisplays();
    } else if (event.target.id == 'biosphereYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setBiosphereAnnualReduction(parseFloat(event.target.value));
        document.getElementById('biosphereYearsDisplay').textContent = event.target.value;
    } else if (event.target.id == 'deepOceanYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setDeepOceanAnnualReduction(parseFloat(event.target.value));
        document.getElementById('deepOceanYearsDisplay').textContent = event.target.value;
    } else if (event.target.id == 'geologicalYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setGeologicalAnnualReduction(parseFloat(event.target.value));
        document.getElementById('geologicalYearsDisplay').textContent = event.target.value;
    }

    // We don't need to listen for 'input' events from any other controls, so no 'else' is needed here
}

/**
 * Override the sector km when an explicit test distanceKm was set
 * 
 * @param {number} distanceKm - number of kilometres to use for this test data
 */
function overrideSectorKm(distanceKm) {
    // Update the sector param and slider, to handle choosing a profile in a different sector than was initially set
    setSectorKmParam(distanceKm, isDebug);
    const sectorSlider = document.getElementById('sectorSlider');
    sectorSlider.value = distanceKm;
    const sectorDisplay = document.getElementById('sectorDisplay');
    sectorDisplay.textContent = getSectorRangeString(distanceKm);
    logIfDebug(`overrideSectorKm(${distanceKm}) updated sector slider and display`);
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
    logIfDebug(`recalculateProfile(${JSON.stringify(selectedProfile)})`);

    // Recalculating the profile requires setting the distance slider's initial value and range.
    // If the user moves the slider, the min and max won't change, but we'll need to recalculate all the distance-related values.
    const distanceSlider = document.getElementById('distanceSlider');
    const min = selectedProfile.kilometres * (1 - SLIDER_KM_RANGE);
    const max = selectedProfile.kilometres * (1 + SLIDER_KM_RANGE);
    // Reset the distanceKm min, max, and value to match the profile
    distanceSlider.min = min.toFixed(0);
    distanceSlider.max = max.toFixed(0);
    distanceSlider.value = selectedProfile.kilometres;
    handleDistanceChange(selectedProfile.kilometres);
    setDistanceKmParam(selectedProfile.kilometres, isDebug);
    // Update the sector param and slider, to handle choosing a profile in a different sector than was initially set
    overrideSectorKm(selectedProfile.kilometres);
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
    const titleText = `Your ${passengerCount == 1 ? "seat's" : passengerCount + " seats'"} ${getFormattedNumber(passengerCount / seatsCount * 100)}% share of ${tripCount > 1 ? tripCount + ' trips' : 'the trip'}`;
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
