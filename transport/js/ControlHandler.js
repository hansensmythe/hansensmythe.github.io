import {
    FLIGHT_PROFILE_BUTTON_NAME,
    MODEL_BUTTON_NAME,
    MAXIMUM_PASSENGERS,
    MAXIMUM_TRIPS,
    MAXIMUM_YEARS
} from './ParamHandler.js';

import { MODELS } from './publicFlightsData.js';

/** 
 * Convenience function for writeData. Used for tripType, models, and flight profiles.
 * Returns undefined if no button had been checked, so calling methods can tell when to bail out.
 * 
 * @param {string} buttonName - Name of button
 * @returns {string} The value of the selected button, or undefined if nothing is selected
 */
export function getSelectedButtonValue(buttonName) {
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

export function initializeStaticControls() {
    populateDropdown('passengerCountSelector', 0, MAXIMUM_PASSENGERS);
    populateDropdown('tripCountSelector', 1, MAXIMUM_TRIPS);
    document.getElementById('yearsSlider').max = MAXIMUM_YEARS;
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

/**
 * Given a sector in kilometres, populate the model buttons with appropriate models for that sector.
 * 
 * @param {number} targetKilometres - Sector kilometres used to filter model names
 * @param {boolean} isDebug - if true, write a message to the console log
 */
export function replaceModelButtons(targetKilometres, isDebug) {
    const filteredModels = MODELS.filter((model) => model.hasMatchingSector(targetKilometres));
    const filteredModelNames = filteredModels.map(filteredModel => filteredModel.name);  
    if (isDebug) {
        console.log(`replaceModelButtons(${targetKilometres}) found matching sectors:`, filteredModelNames);
    }
    replaceButtons('modelButtonDiv', MODEL_BUTTON_NAME, filteredModelNames, false);
}

/**
 * Given a model, populate the profile buttons with that model's profiles
 * 
 * @param {Model} model - Selected aircraft model
 * @param {boolean} isDebug - if true, write a message to the console log
 */
export function replaceProfileButtons(model, isDebug) {
    if (model) {
        const profileNames = model.flightProfiles.map(({ name }) => name); 
        if (isDebug) {
            console.log(`replaceProfileButtons(${model.name}) found profiles:`, profileNames);
        }
        replaceButtons('flightButtonDiv', FLIGHT_PROFILE_BUTTON_NAME, profileNames, true);
    }
}
