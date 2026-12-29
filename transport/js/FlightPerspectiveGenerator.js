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
    getTimeToHiroshimaText
} from './flightCharts.js';
import { 
    DEPENDENT_PARAMS,
    INDEPENDENT_PARAMS,
    DEFAULT_SECTOR_KM,
    ParamHandler
} from './ParamHandler.js';
import {
    CONTROLS,
    DEFAULT_YEARS,
    ControlHandler,
} from './ControlHandler.js'

// Map between query param integer value and tripType button value
const TRIP_TYPES = {
    'oneway': 1,
    'return': 2
};

// Define global document elements populated during initialization
let seatsChart = null;
let flightChart = null;
let controlHandler = null;
let paramHandler = null;
let prm = null;
let isDebug = false;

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
    controlHandler = new ControlHandler(isDebug);
    paramHandler = new ParamHandler(isDebug);
    // Listen for changes to all page elements
    const contents = document.getElementById(CONTROLS.ELEMENTS.CONTENTS);
    contents.addEventListener('change', handleChangeEvent);
    contents.addEventListener('click', handleClickEvent);
    contents.addEventListener('input', handleInputEvent);
    // Add constants to page
    controlHandler.setMjPerKg(MJ_PER_KG_JET_FUEL);
    controlHandler.setCO2PerKg(CO2_PER_KG_JET_FUEL);
    controlHandler.setKmRange();

    // Initialize static dropdown lists
    controlHandler.initializeStaticControls();

    // Ensure that when sector is initially shown, it has a value that matches some models
    controlHandler.setSector(DEFAULT_SECTOR_KM);
    // And ensure that the model buttons match unless overridden later by query parameters
    controlHandler.replaceModelButtons(DEFAULT_SECTOR_KM);
    // And set the slider and display years to the default
    controlHandler.setYears(DEFAULT_YEARS);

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
    const actionableParams = paramHandler.getValidQueryParams();
    // Define functions to update controls from query parameters. Note that we should not dispatchEvent from here
    // (and therefore cause handleChangeEvent to fire) because Events happen upon user changing a control, and 
    // those events will update query parameters. Instead, both this function and the various event controllers
    // call the same function at a point after both control and query params have been brought into agreement.
    const paramHandlers = {
        [DEPENDENT_PARAMS.PASSENGERS]: function(passengerCount) {
            // Pass the query param value into the selector
            controlHandler.setPassengers(passengerCount);
            handlePassengerCountChange();
        },
        [DEPENDENT_PARAMS.TRIPTYPE]: function(tripType) {
            controlHandler.getMatchingButton(CONTROLS.BUTTONS.TRIP_TYPE, tripType == 2 ? 'return' : 'oneway').checked = true;
            logIfDebug(`Updated trip type control from query parameter: ${tripType}`);
            handleTripTypeChange();
        },
        [DEPENDENT_PARAMS.TRIPS]: function(tripCount) {
            controlHandler.setTrips(tripCount);
            handleTripCountChange();
        },
        [DEPENDENT_PARAMS.SECTORKM]: function(sectorKm) {
            controlHandler.setSector(sectorKm);
            // Update the sector display, then load the aircraft models that match the query parameter or default value
            handleSectorChange();
        },
        [DEPENDENT_PARAMS.MODEL]: function({ model, profileIndex }) {
            // Apply the query parameter value to the matching model button
            const selectedModelButton = controlHandler.getMatchingButton(CONTROLS.BUTTONS.MODEL, model.name);
            if (selectedModelButton) {
                selectedModelButton.checked = true;
                logIfDebug(`Checked model button from query parameter: ${model.name}`);
            }
            // handleModelSelection will repopulate profile buttons and select the default first one
            if (handleModelSelection(model) && profileIndex != undefined) {
                // Check corresponding profile button
                const selectedProfile = model.flightProfiles[profileIndex];
                if (selectedProfile) {
                    const matchingButton = controlHandler.getMatchingButton(CONTROLS.BUTTONS.PROFILE, selectedProfile.name);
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
            controlHandler.setDistance(distanceKm);
            // We should NOT be overriding the sector here! That may break URL loading later if sector and distance don't cooperate
            // Because recalculateProfile etc. may have overwritten the original distance param when loading model and profile,
            // return the value to its original state
            paramHandler.setDistanceKmParam(distanceKm);
            writeData();
        },
        [INDEPENDENT_PARAMS.YEARS]: function(years) {
            controlHandler.setYears(years);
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
    if (event.target.id == CONTROLS.DROPDOWNS.PASSENGERS) {
        logIfDebug(`handleChangeEvent passenger count=${event.target.value}`);
        if (event.target.value == 0) {
            // Reset everything
            paramHandler.removeQueryParams(8);
            hideQuestionElements(8);
            hideChartElements(true);
        } else {
            // Add or update the param in the URL
            paramHandler.setPassengerCountParam(event.target.value);
            handlePassengerCountChange();
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.name == CONTROLS.BUTTONS.TRIP_TYPE) {
        logIfDebug(`handleChangeEvent trip type=${event.target.value}`);
        // Add or update the param in the URL
        paramHandler.setTripTypeParam(TRIP_TYPES[event.target.value]);
        handleTripTypeChange(event.target.value);
        writeData();
    } else if (event.target.id == CONTROLS.DROPDOWNS.TRIPS) {
        logIfDebug(`handleChangeEvent trip count=${event.target.value}`);
        if (event.target.value == 0) {
            // Remove this and its dependent parameters
            paramHandler.removeQueryParams(6);
            // Reset everything but this question
            hideQuestionElements(6);
            hideChartElements(true);
        } else {
            // Add or update the param in the URL
            paramHandler.setTripCountParam(event.target.value);
            handleTripCountChange();
            // And just in case we're modifying a flight that's already displayed:
            writeData();
        }
    } else if (event.target.id == CONTROLS.RANGES.SECTOR) {
        logIfDebug(`handleChangeEvent sectorKm=${event.target.value}`);
        // We will have updated the model buttons and sectorDisplay in handleInputEvent. Now that we have a new stable value,
        // update the page elements' visibility and update the query parameters to match
        showElement('aircraftMatches');
        hideElement('selectedAircraft');
        hideQuestionElements(4);
        // Remove model, profile, and distance query params, as the model list has just been changed
        paramHandler.removeQueryParams(2);
        // Add or update the param in the URL
        paramHandler.setSectorKmParam(event.target.value);
        // No point calling replaceProfileButtons because we just hid that element
        hideChartElements(true);
    } else if (event.target.name == CONTROLS.BUTTONS.PROFILE) {
        logIfDebug(`handleChangeEvent flight profile=${event.target.value}`);
        const modelName = controlHandler.getSelectedButtonValue(CONTROLS.BUTTONS.MODEL);
        if (modelName) {
            const model = findSelectedModel(modelName);
            const profileIndex = model.getProfileIndexFromName(event.target.value);
            // Add or update the param in the URL
            paramHandler.setProfileParam(profileIndex);
            handleProfileSelection(model, profileIndex);
            writeData();
        }
    } else if (event.target.id == CONTROLS.RANGES.DISTANCE) {
        logIfDebug(`handleChangeEvent distance=${event.target.value}`);
        // We do not need to update the distance display here because we've been doing it constantly in handleInputEvent.
        // Add or update the param in the URL.
        paramHandler.setDistanceKmParam(event.target.value);
        writeData();
    } else if (event.target.id == CONTROLS.RANGES.YEARS) {
        logIfDebug(`handleChangeEvent years=${event.target.value}`);
        // We do not need to update the years display here because we've been doing it constantly in handleInputEvent.
        // Add or update the param in the URL        
        paramHandler.setYearsParam(event.target.value);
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
    const selectedModelButton = controlHandler.getMatchingButton(CONTROLS.BUTTONS.MODEL, model.name);
    if (selectedModelButton) {
        selectedModelButton.checked = true;

        controlHandler.updateAircraftDisplay(model.name);
        // Once selected, we don't need to see the list again
        hideElement('aircraftMatches');
        showElement('selectedAircraft');
        showElement('flightProfiles');
        showElement('whatDistance');
        showElement('howManyYears');
        controlHandler.replaceProfileButtons(model);
        // Recalculate using the default first flight profile
        recalculateProfile(model.flightProfiles[0]);
    } else {
        // Remove model, profile, and distance query params, as the model list has been changed
        paramHandler.removeQueryParams(2);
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


function handleClickEvent(event) {
    if (event.target.id == CONTROLS.DROPDOWNS.TRIPS) {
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
    } else if (event.target.name == CONTROLS.BUTTONS.MODEL) {
        logIfDebug(`handleClickEvent model=${event.target.value}`);
        // This is a click event rather than a change event so that the following scenario is handled:
        // - user selects people, number of flights, trip length, aircraft
        // - user then selects 0 flights, then 1 flight so that aircraftMatches is hidden, then clicks CONTROLS.SLIDERS.SECTOR
        // At this point list of aircraft is shown with previously selected aircraft selected. The user should be
        // able to click on the existing selection or change to another one, and get the same functionality.
        // Look up the model matching the target name.
        const selectedModel = findSelectedModel(event.target.value);
        // Add or update the absolute index of the selected model in the URL
        paramHandler.setModelParam(findSelectedModelIndex(selectedModel.name));
        // Update the profiles and change page element visibility accordingly
        if (handleModelSelection(selectedModel)) {
            // Since model has changed, use the first profile
            paramHandler.setProfileParam(0);
            writeData();
        }
    }
}

/**
 * Used by applyQueryParams and handleInputEvent to filter the list of models and hide or display various page elements.
 */
function handleSectorChange() {
    // Generate a filtered subset of models that match the kilometres flown.
    const targetKilometres = controlHandler.getSectorSliderValue();
    controlHandler.updateSectorDisplay(targetKilometres);
    controlHandler.replaceModelButtons(targetKilometres);
}

/**
 * For every control, listen for an 'input' event and fire the appropriate function to update values.
 * 
 * @param {object} event - The object describing the input element on the page
 */
function handleInputEvent(event) {
    if (event.target.id == CONTROLS.RANGES.SECTOR) {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        handleSectorChange();
    } else if (event.target.id == CONTROLS.RANGES.DISTANCE) {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        // We do not need to update the param here because we'll do it in handleChangeEvent once input is finished.
        // Similarly, don't writeData here because we'll do it in handleChangeEvent.
        controlHandler.updateDistanceDisplay(event.target.value);
    } else if (event.target.id == CONTROLS.RANGES.YEARS) {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        controlHandler.updateYearsDisplay(event.target.value);
        // Don't bother to writeData here - we're only updating the display.
        // However, we do writeData when handling CONTROLS.SLIDERS.YEARS in handleChangeEvent.
    } else if (event.target.id == 'radiativeForcing') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setRadiativeForcingDays(event.target.value);
        controlHandler.updateRadiativeForcingDisplay(event.target.value);
    } else if (event.target.id == 'carbonIntensity') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setKgCO2ePerMJ(event.target.value);
        controlHandler.updateCarbonIntensityDisplay(event.target.value);
    } else if (event.target.id == CONTROLS.RANGES.BIOSPHERE) {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setBiosphereFraction(parseFloat(event.target.value));
        controlHandler.updateFractionDisplays(prm);
    } else if (event.target.id == CONTROLS.RANGES.GEOLOGICAL) {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setGeologicalFraction(parseFloat(event.target.value));
        controlHandler.updateFractionDisplays(prm);
    } else if (event.target.id == 'biosphereYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setBiosphereAnnualReduction(parseFloat(event.target.value));
        controlHandler.updateBiosphereYearsDisplay(event.target.value);
    } else if (event.target.id == 'deepOceanYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setDeepOceanAnnualReduction(parseFloat(event.target.value));
        controlHandler.updateDeepOceanYearsDisplay(event.target.value);
    } else if (event.target.id == 'geologicalYears') {
        logIfDebug(`handleInputEvent ${event.target.id || event.target.name}=${event.target.value}`);
        prm.setGeologicalAnnualReduction(parseFloat(event.target.value));
        controlHandler.updateGeologicalYearsDisplay(event.target.value);
    }

    // We don't need to listen for 'input' events from any other controls, so no 'else' is needed here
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
    controlHandler.adjustDistanceRange(selectedProfile.kilometres);
    paramHandler.setDistanceKmParam(selectedProfile.kilometres);
    // Update the sector param and slider, to handle choosing a profile in a different sector than was initially set
    controlHandler.setSector(selectedProfile.kilometres);
    paramHandler.setSectorKmParam(selectedProfile.kilometres);
}

/**
* Calculates the kilograms of fuel burned overall and just the share for the given number of passengers,
* then derives all other reported values to insert into the data and chart.
*/
function writeData() {
    const modelName = controlHandler.getSelectedButtonValue(CONTROLS.BUTTONS.MODEL);
    if (!modelName) {
        // The user is playing with other controls before the model has been chosen. Ignore.
    } else {
        const yearsToRender = controlHandler.getYearsSliderValue();
        const kilometres = controlHandler.getDistanceSliderValue();
        const tripType = TRIP_TYPES[controlHandler.getSelectedButtonValue(CONTROLS.BUTTONS.TRIP_TYPE)];
        const tripCount = controlHandler.getTripCountValue();
        const passengerCount = controlHandler.getPassengerCountValue();
        const selectedModel = findSelectedModel(modelName);
        const selectedProfileName = controlHandler.getSelectedButtonValue(CONTROLS.BUTTONS.PROFILE);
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
 * @param {number} yearsToRender - Number of years for which to calculate results
 * @param {number} yearsTo1Hiroshima - number of years until the flight generates one Hiroshima's warming, or undefined if past yearsToRender
 * @param {number} seatsCount - Total number of seats on the plane
 */
function writeSeatsData({ kgBurnedFuel, burnedMegajoules, totalMegajoules, yearsToRender, yearsTo1Hiroshima }, seatsCount) {
    const tripCount = controlHandler.getTripCountValue();
    const passengerCount = controlHandler.getPassengerCountValue();
    controlHandler.updateSeatsTitle(passengerCount, seatsCount, tripCount);
    controlHandler.updateSeatsBurnedFuel(kgBurnedFuel);
    controlHandler.updateSeatsBurnedCO2(Math.round(kgBurnedFuel * CO2_PER_KG_JET_FUEL));
    controlHandler.updateSeatsTotalCO2(Math.round(burnedMegajoules * prm.kgCO2ePerMJ));
    controlHandler.updateSeatsImmediateHeat(totalMegajoules / MJ_PER_HIROSHIMA * 100);
    controlHandler.updateSeatsGreenhouseHeat(getTimeToHiroshimaText(prm.radiativeForcingYears, totalMegajoules, yearsToRender, yearsTo1Hiroshima));
}

/**
 * Populate the flight-specific values on the page
 * 
 * @param {number} kgBurnedFuel  - kilograms of fuel burned for this flight (or multiple flights)
 * @param {number} burnedMegajoules - Amount of heat generated from this flight
 * @param {number} totalMegajoules - Derived from multiplying burnedMegajoules by ratio between burned CO2 and total CO2
 * @param {number} yearsToRender - Number of years for which to calculate results
 * @param {number} yearsTo1Hiroshima - number of years until the flight generates one Hiroshima's warming, or undefined if past yearsToRender
 * @param {number} burn - Rate of fuel burning for this flight profile, in kg/km
 */
function writeFlightData({ kgBurnedFuel, burnedMegajoules, totalMegajoules, yearsToRender, yearsTo1Hiroshima }, burn) {
    const tripCount = controlHandler.getTripCountValue();
    // For the title we could have included labelText e.g. "Boeing 787-9 - Long Haul (304 seats)"
    // but the title is simpler just dealing with tripCount
    controlHandler.updateFlightTitle(`Cumulative impact of ${tripCount > 1 ? 'these ' + tripCount + ' flights' : 'this flight'}`);
    controlHandler.updateFlightBurn(burn);
    controlHandler.updateFlightBurnedFuel(kgBurnedFuel);
    controlHandler.updateFlightBurnedCO2(Math.round(kgBurnedFuel * CO2_PER_KG_JET_FUEL));

    // totalMegajoules = burnedMegajoules * burnToTotalRatio;
    // Calculate the total lifecycle CO2 for oil sands jet fuel
    controlHandler.updateFlightTotalCO2(Math.round(burnedMegajoules * prm.kgCO2ePerMJ));
    controlHandler.updateFlightImmediateHeat(totalMegajoules / MJ_PER_HIROSHIMA * 100);
    controlHandler.updateFlightGreenhouseHeat(getTimeToHiroshimaText(prm.radiativeForcingYears, totalMegajoules, yearsToRender, yearsTo1Hiroshima));
}
