import {
    MAXIMUM_PASSENGERS,
    MAXIMUM_TRIPS,
    MAXIMUM_YEARS,
    SLIDER_KM_RANGE
} from './ParamHandler.js';

import { MODELS } from './publicFlightsData.js';

export const DEFAULT_YEARS = 5000;
export const SECTOR_RANGES = [
    { name: 'Commuter', min: 0, max: 751 },
    { name: 'Regional', min: 752, max: 1584 },
    { name: 'Short Haul', min: 1585, max: 2722 },
    { name: 'Medium Haul', min: 2723, max: 7455 },
    { name: 'Long Haul', min: 7456, max: Number.MAX_SAFE_INTEGER },
];

// Control constants
export const CONTROLS = {
    BUTTONS: {
        PROFILE: 'flightProfile',
        MODEL: 'model',
        TRIP_TYPE: 'oneOrTwoWay'
    },
    DISPLAYS: {
        BIOSPHERE: 'biosphereFractionDisplay',
        BIOSPHERE_YEARS: 'biosphereYearsDisplay',
        CARBON: 'carbonIntensityDisplay',
        CO2_PER_KG: 'co2PerKg',
        DEEPOCEAN: 'deepOceanFractionDisplay',
        DEEPOCEAN_YEARS: 'deepOceanYearsDisplay',
        DISTANCE: 'distanceDisplay',
        GEOLOGICAL: 'geologicalFractionDisplay',
        GEOLOGICAL_YEARS: 'geologicalYearsDisplay',
        KM_RANGE: 'kmRange',
        MJ_PER_KG: 'mjPerKg',
        RADIATIVE: 'radiativeForcingDisplay',
        SECTOR: 'sectorDisplay',
        SELECTED_AIRCRAFT: 'selectedAircraft',
        YEARS: 'yearsDisplay'
    },
    DROPDOWNS: {
        PASSENGERS: 'passengerCountSelector',
        TRIPS: 'tripCountSelector'
    },
    ELEMENTS: {
        CONTENTS: 'contents'
    },
    RANGES: {
        BIOSPHERE: 'biosphereFraction',
        DISTANCE: 'distanceSlider',
        GEOLOGICAL: 'geologicalFraction',
        SECTOR: 'sectorSlider',
        YEARS: 'yearsSlider'
    },
    TEXT: {
        FLIGHT: {
            BURN: 'burn',
            BURNED_CO2: 'flightBurnedCO2',
            BURNED_FUEL: 'flightBurnedFuel',
            GREENHOUSE_HEAT: 'flightGreenhouseHeat',
            IMMEDIATE_HEAT: 'flightImmediateHeat',
            TITLE: 'flightTitle',
            TOTAL_CO2: 'flightTotalCO2'
        },
        SEATS: {
            BURNED_CO2: 'seatsBurnedCO2',
            BURNED_FUEL: 'seatsBurnedFuel',
            GREENHOUSE_HEAT: 'seatsGreenhouseHeat',
            IMMEDIATE_HEAT: 'seatsImmediateHeat',
            TITLE: 'seatsTitle',
            TOTAL_CO2: 'seatsTotalCO2'
        }
    }
};

// Use a standard formatter to add commas to numbers for readability
function getFormattedNumber(x) {
    // TODO: Can we get formatting and also number of decimals? 
    return x.toLocaleString();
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

export class ControlHandler {
    constructor(isDebug) {
        this.isDebug = isDebug;
    }
    logIfDebug(msg, opt) {
        if (this.isDebug) {
            console.log(msg, opt);
        }
    }
    initializeStaticControls() {
        populateDropdown(CONTROLS.DROPDOWNS.PASSENGERS, 0, MAXIMUM_PASSENGERS);
        populateDropdown(CONTROLS.DROPDOWNS.TRIPS, 1, MAXIMUM_TRIPS);
        document.getElementById(CONTROLS.RANGES.YEARS).max = MAXIMUM_YEARS;
    }
    adjustDistanceRange(profileKm) {
        const distanceSlider = document.getElementById(CONTROLS.RANGES.DISTANCE);
        const min = profileKm * (1 - SLIDER_KM_RANGE);
        const max = profileKm * (1 + SLIDER_KM_RANGE);
        // Reset the distanceKm min, max, and value to match the profile
        distanceSlider.min = min.toFixed(0);
        distanceSlider.max = max.toFixed(0);
        distanceSlider.value = profileKm;
        this.updateDistanceDisplay(profileKm);
        this.logIfDebug(`Updated distance range and display from flight profile: ${profileKm}`);
    }
    getDistanceSliderValue() {
        return getIntegerElementValue(CONTROLS.RANGES.DISTANCE);
    }
    getMatchingButton(buttonName, valueToMatch) {
        return document.querySelector(`input[name="${buttonName}"][value="${valueToMatch}"]`);
    }
    getPassengerCountValue() {
        return getIntegerElementValue(CONTROLS.DROPDOWNS.PASSENGERS);
    }
    getSectorSliderValue() {
        return getIntegerElementValue(CONTROLS.RANGES.SECTOR);
    }
    getSelectedButtonValue(buttonName) {
        // Note that if a model has not been selected, but the user starts playing with the other controls,
        // change events will get generated that will try to recalculate things, but we won't find a value.
        const queryResult = document.querySelector(`input[name="${buttonName}"]:checked`);
        if (queryResult) {
            return queryResult.value;
        } else {
            return undefined;
        }
    }
    getTripCountValue() {
        return getIntegerElementValue(CONTROLS.DROPDOWNS.TRIPS);
    }
    getYearsSliderValue() {
        return getIntegerElementValue(CONTROLS.RANGES.SECTOR);
    }
    replaceModelButtons(targetKilometres) {
        const filteredModels = MODELS.filter((model) => model.hasMatchingSector(targetKilometres));
        const filteredModelNames = filteredModels.map(filteredModel => filteredModel.name);
        this.logIfDebug(`replaceModelButtons(${targetKilometres}) found matching sectors:`, filteredModelNames);
        replaceButtons('modelButtonDiv', CONTROLS.BUTTONS.MODEL, filteredModelNames, false);
    }
    replaceProfileButtons(model) {
        if (model) {
            const profileNames = model.flightProfiles.map(({ name }) => name);
            this.logIfDebug(`replaceProfileButtons(${model.name}) found profiles:`, profileNames);
            replaceButtons('flightButtonDiv', CONTROLS.BUTTONS.PROFILE, profileNames, true);
        }
    }
    setCO2PerKg(value) {
        document.getElementById(CONTROLS.DISPLAYS.CO2_PER_KG).textContent = value;
    }
    setDistance(distanceKm) {
        document.getElementById(CONTROLS.RANGES.DISTANCE).value = distanceKm;
        this.updateDistanceDisplay(distanceKm);
        this.logIfDebug(`Updated distance control and display: ${distanceKm} km`);
    }
    setKmRange() {
        document.getElementById(CONTROLS.DISPLAYS.KM_RANGE).textContent = getFormattedNumber(SLIDER_KM_RANGE * 100);
    }
    setMjPerKg(value) {
        document.getElementById(CONTROLS.DISPLAYS.MJ_PER_KG).textContent = value;
    }
    setPassengers(passengerCount) {
        document.getElementById(CONTROLS.DROPDOWNS.PASSENGERS).value = passengerCount;
        this.logIfDebug(`Updated passenger count: ${passengerCount}`);
    }
    setSector(sectorKm) {
        document.getElementById(CONTROLS.RANGES.SECTOR).value = sectorKm;
        this.updateSectorDisplay(sectorKm);
        this.logIfDebug(`Updated sector control and display: ${sectorKm}`);
    }
    setTrips(tripCount) {
        document.getElementById(CONTROLS.DROPDOWNS.TRIPS).value = tripCount;
        this.logIfDebug(`Updated trip count: ${tripCount}`);
    }
    setYears(years) {
        document.getElementById(CONTROLS.RANGES.YEARS).value = years;
        this.updateYearsDisplay(years);
        this.logIfDebug(`Updated years control and display: ${years}`);
    }
    updateAircraftDisplay(aircraftName) {
        document.getElementById(CONTROLS.DISPLAYS.SELECTED_AIRCRAFT).textContent = `Your selected aircraft: ${aircraftName}`;
    }
    updateBiosphereYearsDisplay(years) {
        document.getElementById(CONTROLS.DISPLAYS.BIOSPHERE_YEARS).textContent = years;
    }
    updateCarbonIntensityDisplay(value) {
        document.getElementById(CONTROLS.DISPLAYS.CARBON).textContent = value;
    }
    updateDeepOceanYearsDisplay(years) {
        document.getElementById(CONTROLS.DISPLAYS.DEEPOCEAN_YEARS).textContent = years;
    }
    updateDistanceDisplay(distanceKm) {
        document.getElementById(CONTROLS.DISPLAYS.DISTANCE).textContent = distanceKm;
    }
    updateFlightBurn(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.BURN).innerText = value;
    }
    updateFlightBurnedCO2(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.BURNED_CO2).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateFlightBurnedFuel(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.BURNED_FUEL).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateFlightGreenhouseHeat(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.GREENHOUSE_HEAT).innerText = value;
    }
    updateFlightImmediateHeat(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.IMMEDIATE_HEAT).innerText = `${getFormattedNumber(value)}%`;
    }
    updateFlightTitle(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.TITLE).innerText = value;
    }
    updateFlightTotalCO2(value) {
        document.getElementById(CONTROLS.TEXT.FLIGHT.TOTAL_CO2).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateFractionDisplays(prm) {
        document.getElementById(CONTROLS.RANGES.BIOSPHERE).value = getFormattedNumber(prm.biosphereFraction);
        document.getElementById(CONTROLS.RANGES.GEOLOGICAL).value = getFormattedNumber(prm.geologicalFraction);
        document.getElementById(CONTROLS.DISPLAYS.BIOSPHERE).textContent = getFormattedNumber(prm.biosphereFraction * 100);
        document.getElementById(CONTROLS.DISPLAYS.DEEPOCEAN).textContent = getFormattedNumber(prm.deepOceanFraction * 100);
        document.getElementById(CONTROLS.DISPLAYS.GEOLOGICAL).textContent = getFormattedNumber(prm.geologicalFraction * 100);
    }
    updateGeologicalYearsDisplay(years) {
        document.getElementById(CONTROLS.DISPLAYS.GEOLOGICAL_YEARS).textContent = years;
    }
    updateRadiativeForcingDisplay(value) {
        document.getElementById(CONTROLS.DISPLAYS.RADIATIVE).textContent = value;
    }
    updateSeatsBurnedCO2(value) {
        document.getElementById(CONTROLS.TEXT.SEATS.BURNED_CO2).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateSeatsBurnedFuel(value) {
        document.getElementById(CONTROLS.TEXT.SEATS.BURNED_FUEL).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateSeatsGreenhouseHeat(value) {
        document.getElementById(CONTROLS.TEXT.SEATS.GREENHOUSE_HEAT).innerText = value;
    }
    updateSeatsImmediateHeat(value) {
        document.getElementById(CONTROLS.TEXT.SEATS.IMMEDIATE_HEAT).innerText = `${getFormattedNumber(value)}%`;
    }
    updateSeatsTitle(passengerCount, seatsCount, tripCount) {
        const titleText = `Your ${passengerCount == 1 ? "seat's" : passengerCount + " seats'"} ${getFormattedNumber(passengerCount / seatsCount * 100)}% share of ${tripCount > 1 ? tripCount + ' trips' : 'the trip'}`
        document.getElementById(CONTROLS.TEXT.SEATS.TITLE).innerText = titleText;
    }
    updateSeatsTotalCO2(value) {
        document.getElementById(CONTROLS.TEXT.SEATS.TOTAL_CO2).innerText = `${getFormattedNumber(value)} kg`;
    }
    updateSectorDisplay(sectorKm) {
        const sectorDisplay = document.getElementById(CONTROLS.DISPLAYS.SECTOR);
        sectorDisplay.textContent = SECTOR_RANGES.find(sector => sector.min <= sectorKm && sector.max >= sectorKm).name;;
    }
    updateYearsDisplay(years) {
        const yearsDisplay = document.getElementById(CONTROLS.DISPLAYS.YEARS);
        yearsDisplay.textContent = years;
    }
}
