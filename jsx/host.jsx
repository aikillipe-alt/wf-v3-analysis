var WFE = WFE || {};

(function (NS) {
    var RECENT_FFX_FILE = "ae_fav_ffx_recent.txt";
    var RECENT_VISUAL_FILE = "ae_fav_visual_recent.txt";
    var PROJECT_TRANSFER_FILE = "wfe_project_items_transfer.aep";
    var QUICK_REVERSE_CUSTOM_FILE = "wfe_quick_reverse_custom.txt";
    var QUICK_REVERSE_PRESET = "wizard reverse v5.ffx";
    var QUICK_REMAP_PRESET = "wizard remap v1.ffx";
    var MOTION_TILES_PRESET = "motion tiles.ffx";
    var DEEP_GLOW_PRESET = "deepglow.ffx";
    var COPIED_EFFECTS_FILE = "wfe_copied_effects.json";
    var COPIED_SELECTED_EFFECTS_FILE = "wfe_copied_selected_effects.json";
    var COPIED_GRAPH_FILE = "wfe_copied_graph.json";

    NS._copiedEffects = NS._copiedEffects || [];
    NS._copiedSelectedEffects = NS._copiedSelectedEffects || [];
    NS._copiedGraph = NS._copiedGraph || null;

    function parsePayload(payloadText) {
        if (!payloadText) return {};
        try {
            if (typeof JSON !== "undefined" && JSON.parse) {
                return JSON.parse(payloadText);
            }
        } catch (jsonError) {}
        try {
            return eval("(" + payloadText + ")");
        } catch (evalError) {}
        return {};
    }

    function ok(message, data) {
        return { ok: true, message: message || "", data: data || null };
    }

    function fail(message, data) {
        return { ok: false, message: message || "Command failed.", data: data || null };
    }

    function isArray(value) {
        return Object.prototype.toString.call(value) === "[object Array]";
    }

    function jsonEscape(value) {
        return String(value == null ? "" : value)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, "\\\"")
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n")
            .replace(/\t/g, "\\t");
    }

    function safeJson(value, depth) {
        if (depth > 20) return "null";
        if (value === null || typeof value === "undefined") return "null";
        var type = typeof value;
        if (type === "string") return "\"" + jsonEscape(value) + "\"";
        if (type === "number") return isFinite(value) ? String(value) : "0";
        if (type === "boolean") return value ? "true" : "false";
        if (isArray(value)) {
            var out = [];
            for (var i = 0; i < value.length; i++) out.push(safeJson(value[i], depth + 1));
            return "[" + out.join(",") + "]";
        }
        if (type === "object") {
            var parts = [];
            for (var key in value) {
                try {
                    if (typeof value[key] !== "function") {
                        parts.push(safeJson(String(key), depth + 1) + ":" + safeJson(value[key], depth + 1));
                    }
                } catch (ignoreProperty) {}
            }
            return "{" + parts.join(",") + "}";
        }
        return "\"" + jsonEscape(value) + "\"";
    }

    function send(obj) {
        try {
            return safeJson(obj, 0);
        } catch (e) {
            return "{\"ok\":false,\"message\":\"Command response failed.\",\"data\":null}";
        }
    }

    function arrayIndexOf(arr, value) {
        if (!arr) return -1;
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] === value) return i;
        }
        return -1;
    }

    function activeComp(message) {
        var comp = app.project.activeItem;
        if (!(comp instanceof CompItem)) {
            throw new Error(message || "Open a composition first.");
        }
        return comp;
    }

    function requireSelected(comp, message) {
        if (!comp.selectedLayers || comp.selectedLayers.length === 0) {
            throw new Error(message || "Select at least one layer.");
        }
    }

    function selectedLayersCopy(comp) {
        var selected = [];
        for (var i = 0; i < comp.selectedLayers.length; i++) {
            selected.push(comp.selectedLayers[i]);
        }
        return selected;
    }

    function selectedTiming(selected) {
        var minIn = selected[0].inPoint;
        var maxOut = selected[0].outPoint;
        for (var i = 1; i < selected.length; i++) {
            if (selected[i].inPoint < minIn) minIn = selected[i].inPoint;
            if (selected[i].outPoint > maxOut) maxOut = selected[i].outPoint;
        }
        return { minIn: minIn, maxOut: maxOut };
    }

    function isPrecomp(layer) {
        return layer.source && layer.source instanceof CompItem;
    }

    function getNumericCompNameSet() {
        var set = {};
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item instanceof CompItem) {
                var match = item.name.match(/^(\d+)$/);
                if (match) set[parseInt(match[1], 10)] = true;
            }
        }
        return set;
    }

    function getNextNumericCompName() {
        var used = getNumericCompNameSet();
        var n = 1;
        while (used[n]) n++;
        return n.toString();
    }

    function getNextSequentialNumericNames(count) {
        var used = getNumericCompNameSet();
        var names = [];
        var n = 1;
        while (names.length < count) {
            if (!used[n]) {
                names.push(n.toString());
                used[n] = true;
            }
            n++;
        }
        return names;
    }

    function storageFile(fileName) {
        return new File(Folder.userData.fsName + "/" + fileName);
    }

    function extensionFile(relativePath) {
        var hostFile = new File($.fileName);
        return new File(hostFile.parent.parent.fsName + "/" + relativePath);
    }

    function extensionFileFromPayload(relativePath, payload) {
        var fromPayload = null;
        try {
            if (payload && payload.extensionPath) {
                fromPayload = new File(String(payload.extensionPath).replace(/\\/g, "/") + "/" + relativePath);
                if (fromPayload.exists) return fromPayload;
            }
        } catch (ignorePayloadPath) {}
        var fromHost = extensionFile(relativePath);
        if (fromHost.exists) return fromHost;
        return fromPayload || fromHost;
    }

    function presetFallbackFile(presetName) {
        var sourceRoot = "C:/Editing Source/My effects importent/";
        return new File(sourceRoot + presetName);
    }

    function fileDisplayName(fileObj) {
        if (!fileObj) return "Reverse FFX";
        try {
            return decodeURI(fileObj.name || "Reverse FFX");
        } catch (e) {
            return fileObj.name || "Reverse FFX";
        }
    }

    function parseObjectText(text, fallback) {
        if (!text) return fallback;
        try {
            if (typeof JSON !== "undefined" && JSON.parse) return JSON.parse(text);
        } catch (jsonError) {}
        try {
            return eval("(" + text + ")");
        } catch (evalError) {}
        return fallback;
    }

    function saveObjectFile(fileName, value) {
        var file = storageFile(fileName);
        if (!file.open("w")) return false;
        file.write(safeJson(value, 0));
        file.close();
        return true;
    }

    function loadObjectFile(fileName, fallback) {
        var file = storageFile(fileName);
        if (!file.exists || !file.open("r")) return fallback;
        var text = file.read();
        file.close();
        return parseObjectText(text, fallback);
    }

    function saveData(fileName, dataArray) {
        var file = storageFile(fileName);
        file.open("w");
        for (var i = 0; i < dataArray.length; i++) {
            if (dataArray[i]) file.writeln(dataArray[i].fsName || dataArray[i].toString());
        }
        file.close();
    }

    function loadData(fileName) {
        var file = storageFile(fileName);
        var loadedFiles = [];
        if (file.exists) {
            file.open("r");
            while (!file.eof) {
                var line = file.readln();
                if (line !== "") {
                    var f = new File(line);
                    loadedFiles.push(f);
                }
            }
            file.close();
        }
        return loadedFiles;
    }

    function saveDisplayNames(fileName, namesArray) {
        var file = storageFile(fileName);
        file.open("w");
        for (var i = 0; i < namesArray.length; i++) {
            file.writeln(namesArray[i] || "");
        }
        file.close();
    }

    function loadDisplayNames(fileName, length, sourceFiles) {
        var names = [];
        for (var i = 0; i < length; i++) {
            names.push(sourceFiles && sourceFiles[i] ? sourceFiles[i].name : "");
        }
        var file = storageFile(fileName);
        if (file.exists) {
            file.open("r");
            var idx = 0;
            while (!file.eof && idx < length) {
                var line = file.readln();
                if (line !== "") names[idx] = line;
                idx++;
            }
            file.close();
        }
        return names;
    }

    function saveStringArray(fileName, stringArray) {
        var file = storageFile(fileName);
        file.open("w");
        for (var i = 0; i < stringArray.length; i++) {
            file.writeln(stringArray[i]);
        }
        file.close();
    }

    function loadStringArray(fileName) {
        var file = storageFile(fileName);
        var arr = [];
        if (file.exists) {
            file.open("r");
            while (!file.eof) {
                var line = file.readln();
                if (line !== "") arr.push(line);
            }
            file.close();
        }
        return arr;
    }

    function addRecentEffect(effectName) {
        if (!effectName) return;
        var recentEffects = loadStringArray(RECENT_FFX_FILE);
        effectName = effectName.toString();
        if (arrayIndexOf(recentEffects, effectName) === -1) {
            recentEffects.unshift(effectName);
            if (recentEffects.length > 30) recentEffects.pop();
            saveStringArray(RECENT_FFX_FILE, recentEffects);
        }
    }

    function addRecentVisual(itemName) {
        if (!itemName) return;
        var recentVisuals = loadStringArray(RECENT_VISUAL_FILE);
        itemName = itemName.toString();
        if (arrayIndexOf(recentVisuals, itemName) === -1) {
            recentVisuals.unshift(itemName);
            if (recentVisuals.length > 30) recentVisuals.pop();
            saveStringArray(RECENT_VISUAL_FILE, recentVisuals);
        }
    }

    function openURL(url) {
        if (!url) return;
        if ($.os.toLowerCase().indexOf("windows") !== -1) {
            system.callSystem('cmd.exe /c start "" "' + url + '"');
        } else {
            system.callSystem('open "' + url + '"');
        }
    }

    function setPropertyValue(prop, value, comp) {
        if (!prop) return;
        if (prop.numKeys > 0) {
            var keyAtCurrent = false;
            for (var k = 1; k <= prop.numKeys; k++) {
                if (Math.abs(prop.keyTime(k) - comp.time) < 1e-6) {
                    prop.setValueAtKey(k, value);
                    keyAtCurrent = true;
                    break;
                }
            }
            if (!keyAtCurrent) prop.setValueAtTime(comp.time, value);
        } else {
            prop.setValue(value);
        }
    }

    function getLayerSourceRect(layer, time) {
        var rect = null;
        try {
            rect = layer.sourceRectAtTime(time, true);
        } catch (e) {
            rect = null;
        }
        if (rect && rect.width > 0 && rect.height > 0) return rect;
        if (layer.source && layer.source.width && layer.source.height) {
            var anchor = layer.anchorPoint.valueAtTime(time, false);
            return {
                left: -anchor[0],
                top: -anchor[1],
                width: layer.source.width,
                height: layer.source.height
            };
        }
        return rect || { left: 0, top: 0, width: 0, height: 0 };
    }

    function copyPropertyTree(srcProp, dstProp) {
        if (!srcProp || !dstProp) return;
        try {
            if (srcProp.propertyType === PropertyType.PROPERTY && dstProp.propertyType === PropertyType.PROPERTY) {
                if (srcProp.expressionEnabled) {
                    dstProp.expression = srcProp.expression;
                    dstProp.expressionEnabled = true;
                } else {
                    dstProp.expressionEnabled = false;
                }
                if (srcProp.numKeys && srcProp.numKeys > 0) {
                    while (dstProp.numKeys > 0) dstProp.removeKey(1);
                    for (var k = 1; k <= srcProp.numKeys; k++) {
                        var kt = srcProp.keyTime(k);
                        var kv = srcProp.keyValue(k);
                        dstProp.setValueAtTime(kt, kv);
                        try {
                            dstProp.setInterpolationTypeAtKey(k, srcProp.keyInInterpolationType(k), srcProp.keyOutInterpolationType(k));
                            dstProp.setTemporalEaseAtKey(k, srcProp.keyInTemporalEase(k), srcProp.keyOutTemporalEase(k));
                        } catch (ignoreEase) {}
                        try { dstProp.setTemporalContinuousAtKey(k, srcProp.keyTemporalContinuous(k)); } catch (ignoreContinuous) {}
                        try { dstProp.setTemporalAutoBezierAtKey(k, srcProp.keyTemporalAutoBezier(k)); } catch (ignoreAutoBezier) {}
                    }
                } else {
                    try { dstProp.setValue(srcProp.value); } catch (ignoreValue) {}
                }
            } else if (srcProp.numProperties && srcProp.numProperties > 0) {
                for (var j = 1; j <= srcProp.numProperties; j++) {
                    var childSrc = srcProp.property(j);
                    var childDst = dstProp.property(childSrc.matchName) || dstProp.property(childSrc.name);
                    if (childDst) copyPropertyTree(childSrc, childDst);
                }
            }
        } catch (ignore) {}
    }

    function captureEaseArray(easeArrayValue) {
        var out = [];
        if (!easeArrayValue) return out;
        for (var i = 0; i < easeArrayValue.length; i++) {
            out.push({ speed: easeArrayValue[i].speed, influence: easeArrayValue[i].influence });
        }
        return out;
    }

    function restoreEaseArray(easeData, prop) {
        var out = [];
        if (!easeData) return out;
        var dim = easeData.length;
        try {
            if (prop) dim = propertyDimension(prop);
        } catch (ignoreDim) {}
        for (var i = 0; i < dim; i++) {
            var item = easeData[Math.min(i, easeData.length - 1)] || {};
            out.push(new KeyframeEase(item.speed || 0, item.influence || 0.1));
        }
        return out;
    }

    function captureKeyGraphData(prop, keyIndex, originTime, duration) {
        var time = 0;
        try { time = prop.keyTime(keyIndex); } catch (ignoreTime) {}
        var data = {
            time: time,
            position: duration > 0.0001 ? (time - originTime) / duration : 0
        };
        try { data.inEase = captureEaseArray(prop.keyInTemporalEase(keyIndex)); } catch (ignoreInEase) {}
        try { data.outEase = captureEaseArray(prop.keyOutTemporalEase(keyIndex)); } catch (ignoreOutEase) {}
        try { data.inType = prop.keyInInterpolationType(keyIndex); } catch (ignoreInType) {}
        try { data.outType = prop.keyOutInterpolationType(keyIndex); } catch (ignoreOutType) {}
        try { data.temporalContinuous = prop.keyTemporalContinuous(keyIndex); } catch (ignoreTemporalContinuous) {}
        try { data.temporalAutoBezier = prop.keyTemporalAutoBezier(keyIndex); } catch (ignoreTemporalAutoBezier) {}
        try { data.spatialContinuous = prop.keySpatialContinuous(keyIndex); } catch (ignoreSpatialContinuous) {}
        try { data.spatialAutoBezier = prop.keySpatialAutoBezier(keyIndex); } catch (ignoreSpatialAutoBezier) {}
        try { data.spatialInTangent = prop.keyInSpatialTangent(keyIndex); } catch (ignoreSpatialInA) {
            try { data.spatialInTangent = prop.keyInSpatialTangents(keyIndex); } catch (ignoreSpatialInB) {}
        }
        try { data.spatialOutTangent = prop.keyOutSpatialTangent(keyIndex); } catch (ignoreSpatialOutA) {
            try { data.spatialOutTangent = prop.keyOutSpatialTangents(keyIndex); } catch (ignoreSpatialOutB) {}
        }
        try { data.roving = prop.keyRoving(keyIndex); } catch (ignoreRoving) {}
        return data;
    }

    function capturePropertySnapshot(srcProp) {
        var data = {
            matchName: srcProp.matchName,
            name: srcProp.name,
            propertyType: srcProp.propertyType
        };
        try { data.enabled = srcProp.enabled; } catch (ignoreEnabled) {}
        try { data.expressionEnabled = srcProp.expressionEnabled; } catch (ignoreExpressionEnabled) {}
        try { data.expression = srcProp.expression || ""; } catch (ignoreExpression) {}
        if (srcProp.propertyType === PropertyType.PROPERTY) {
            try {
                if (srcProp.numKeys && srcProp.numKeys > 0) {
                    data.keys = [];
                    for (var k = 1; k <= srcProp.numKeys; k++) {
                        var keyData = {
                            time: srcProp.keyTime(k),
                            value: srcProp.keyValue(k)
                        };
                        try { keyData.inEase = captureEaseArray(srcProp.keyInTemporalEase(k)); } catch (ignoreInEase) {}
                        try { keyData.outEase = captureEaseArray(srcProp.keyOutTemporalEase(k)); } catch (ignoreOutEase) {}
                        try { keyData.inType = srcProp.keyInInterpolationType(k); } catch (ignoreInType) {}
                        try { keyData.outType = srcProp.keyOutInterpolationType(k); } catch (ignoreOutType) {}
                        try { keyData.temporalContinuous = srcProp.keyTemporalContinuous(k); } catch (ignoreTemporalContinuous) {}
                        try { keyData.temporalAutoBezier = srcProp.keyTemporalAutoBezier(k); } catch (ignoreTemporalAutoBezier) {}
                        try { keyData.spatialContinuous = srcProp.keySpatialContinuous(k); } catch (ignoreSpatialContinuous) {}
                        try { keyData.spatialAutoBezier = srcProp.keySpatialAutoBezier(k); } catch (ignoreSpatialAutoBezier) {}
                        try { keyData.spatialInTangent = srcProp.keyInSpatialTangent(k); } catch (ignoreSpatialInA) {
                            try { keyData.spatialInTangent = srcProp.keyInSpatialTangents(k); } catch (ignoreSpatialInB) {}
                        }
                        try { keyData.spatialOutTangent = srcProp.keyOutSpatialTangent(k); } catch (ignoreSpatialOutA) {
                            try { keyData.spatialOutTangent = srcProp.keyOutSpatialTangents(k); } catch (ignoreSpatialOutB) {}
                        }
                        try { keyData.roving = srcProp.keyRoving(k); } catch (ignoreRoving) {}
                        data.keys.push(keyData);
                    }
                } else {
                    data.value = srcProp.value;
                    data.hasValue = true;
                }
            } catch (ignoreValueCapture) {}
        } else if (srcProp.numProperties && srcProp.numProperties > 0) {
            data.children = [];
            for (var j = 1; j <= srcProp.numProperties; j++) {
                try { data.children.push(capturePropertySnapshot(srcProp.property(j))); } catch (ignoreChildCapture) {}
            }
        }
        return data;
    }

    function findSnapshotChild(dstProp, childData) {
        var child = null;
        try { child = dstProp.property(childData.matchName); } catch (ignoreMatch) {}
        if (!child) {
            try { child = dstProp.property(childData.name); } catch (ignoreName) {}
        }
        return child;
    }

    function applyPropertySnapshot(data, dstProp) {
        if (!data || !dstProp) return;
        try { if (typeof data.enabled !== "undefined") dstProp.enabled = data.enabled; } catch (ignoreEnabled) {}
        if (dstProp.propertyType === PropertyType.PROPERTY) {
            try {
                if (data.keys && data.keys.length) {
                    while (dstProp.numKeys > 0) dstProp.removeKey(1);
                    for (var k = 0; k < data.keys.length; k++) {
                        dstProp.setValueAtTime(data.keys[k].time, data.keys[k].value);
                    }
                    for (var e = 0; e < data.keys.length; e++) {
                        var keyIndex = e + 1;
                        try {
                            var nearest = dstProp.nearestKeyIndex(data.keys[e].time);
                            if (nearest > 0) keyIndex = nearest;
                        } catch (ignoreNearest) {}
                        try {
                            if (typeof data.keys[e].inType !== "undefined" && typeof data.keys[e].outType !== "undefined") {
                                dstProp.setInterpolationTypeAtKey(keyIndex, data.keys[e].inType, data.keys[e].outType);
                            }
                        } catch (ignoreTypeApply) {}
                        try {
                            var inEase = restoreEaseArray(data.keys[e].inEase, dstProp);
                            var outEase = restoreEaseArray(data.keys[e].outEase, dstProp);
                            if (inEase.length && outEase.length) dstProp.setTemporalEaseAtKey(keyIndex, inEase, outEase);
                        } catch (ignoreEaseApply) {}
                        try {
                            if (typeof data.keys[e].temporalContinuous !== "undefined") dstProp.setTemporalContinuousAtKey(keyIndex, data.keys[e].temporalContinuous);
                        } catch (ignoreTemporalContinuousApply) {}
                        try {
                            if (typeof data.keys[e].temporalAutoBezier !== "undefined") dstProp.setTemporalAutoBezierAtKey(keyIndex, data.keys[e].temporalAutoBezier);
                        } catch (ignoreTemporalAutoBezierApply) {}
                        try {
                            if (data.keys[e].spatialInTangent && data.keys[e].spatialOutTangent) dstProp.setSpatialTangentsAtKey(keyIndex, data.keys[e].spatialInTangent, data.keys[e].spatialOutTangent);
                        } catch (ignoreSpatialTangentsApply) {}
                        try {
                            if (typeof data.keys[e].spatialContinuous !== "undefined") dstProp.setSpatialContinuousAtKey(keyIndex, data.keys[e].spatialContinuous);
                        } catch (ignoreSpatialContinuousApply) {}
                        try {
                            if (typeof data.keys[e].spatialAutoBezier !== "undefined") dstProp.setSpatialAutoBezierAtKey(keyIndex, data.keys[e].spatialAutoBezier);
                        } catch (ignoreSpatialAutoBezierApply) {}
                        try {
                            if (typeof data.keys[e].roving !== "undefined") dstProp.setRovingAtKey(keyIndex, data.keys[e].roving);
                        } catch (ignoreRovingApply) {}
                    }
                } else if (data.hasValue) {
                    dstProp.setValue(data.value);
                }
                try {
                    if (data.expressionEnabled) {
                        dstProp.expression = data.expression || "";
                        dstProp.expressionEnabled = true;
                    } else {
                        dstProp.expressionEnabled = false;
                    }
                } catch (ignoreExpressionApply) {}
            } catch (ignorePropertyApply) {}
        } else if (data.children && data.children.length) {
            for (var c = 0; c < data.children.length; c++) {
                applyPropertySnapshot(data.children[c], findSnapshotChild(dstProp, data.children[c]));
            }
        }
    }

    function captureEffectsFromLayer(layer) {
        var effects = layer.property("ADBE Effect Parade");
        if (!effects || effects.numProperties === 0) return [];
        var list = [];
        for (var ei = 1; ei <= effects.numProperties; ei++) {
            list.push(capturePropertySnapshot(effects.property(ei)));
        }
        return list;
    }

    function selectedEffectRoot(prop) {
        var current = prop;
        while (current && current.parentProperty) {
            try {
                if (current.parentProperty.matchName === "ADBE Effect Parade") return current;
            } catch (e) {}
            current = current.parentProperty;
        }
        return null;
    }

    function pushUniqueEffect(list, effect) {
        if (!effect) return;
        for (var i = 0; i < list.length; i++) {
            if (list[i] === effect) return;
        }
        list.push(effect);
    }

    function captureSelectedEffects(comp) {
        var selectedProps = [];
        try {
            selectedProps = comp.selectedProperties || [];
        } catch (e) {
            selectedProps = [];
        }
        var list = [];
        for (var i = 0; i < selectedProps.length; i++) {
            var rootEffect = selectedEffectRoot(selectedProps[i]);
            if (rootEffect) pushUniqueEffect(list, rootEffect);
        }
        var snapshots = [];
        for (var e = 0; e < list.length; e++) {
            snapshots.push(capturePropertySnapshot(list[e]));
        }
        return snapshots;
    }

    function applyEffectsToLayer(targetLayer, effectsArray) {
        var targetEffects = targetLayer.property("ADBE Effect Parade");
        if (!targetEffects) return 0;
        var count = 0;
        for (var ei = 0; ei < effectsArray.length; ei++) {
            if (!effectsArray[ei]) continue;
            var srcEffect = effectsArray[ei].children || effectsArray[ei].keys || effectsArray[ei].hasValue ? effectsArray[ei] : capturePropertySnapshot(effectsArray[ei]);
            try {
                var newEffect = targetEffects.addProperty(srcEffect.matchName);
                if (newEffect) {
                    try { newEffect.name = srcEffect.name; } catch (ignoreName) {}
                    applyPropertySnapshot(srcEffect, newEffect);
                    count++;
                }
            } catch (ignore) {}
        }
        return count;
    }

    function effectListItem(effect) {
        return {
            displayName: String(effect.displayName || effect.matchName || ""),
            matchName: String(effect.matchName || ""),
            category: String(effect.category || "")
        };
    }

    function getInstalledEffects() {
        var items = [];
        var seen = {};
        try {
            for (var i = 0; i < app.effects.length; i++) {
                var item = effectListItem(app.effects[i]);
                if (!item.matchName || seen[item.matchName]) continue;
                seen[item.matchName] = true;
                items.push(item);
            }
        } catch (ignoreEffects) {}
        items.sort(function (a, b) {
            return a.displayName.toLowerCase() > b.displayName.toLowerCase() ? 1 : -1;
        });
        return ok("", { items: items });
    }

    function fxPresetItem(name, file, category) {
        if (!file || !file.exists) return null;
        return {
            type: "preset",
            displayName: name,
            matchName: "",
            category: category || "FFX Preset",
            path: file.fsName
        };
    }

    function pushFxPresetItem(items, name, file, category, seenPresetPaths) {
        var item = fxPresetItem(name, file, category);
        if (!item) return;
        var key = String(item.path).toLowerCase();
        if (seenPresetPaths[key]) return;
        seenPresetPaths[key] = true;
        items.push(item);
    }

    function collectFxPresetFiles(folder, category, items, seenPresetPaths, depth, counter) {
        if (!folder || !folder.exists || depth < 0 || counter.count >= counter.max) return;
        var files = [];
        try { files = folder.getFiles(); } catch (ignorePresetFolder) { return; }
        for (var i = 0; i < files.length && counter.count < counter.max; i++) {
            var item = files[i];
            if (item instanceof File && /\.ffx$/i.test(item.name)) {
                pushFxPresetItem(items, fileDisplayName(item), item, category, seenPresetPaths);
                counter.count++;
            } else if (item instanceof Folder && depth > 0) {
                collectFxPresetFiles(item, category, items, seenPresetPaths, depth - 1, counter);
            }
        }
    }

    function addFxPresetSearchFolder(folder, category, items, seenPresetPaths, counter) {
        try {
            if (folder && folder.exists) collectFxPresetFiles(folder, category, items, seenPresetPaths, 5, counter);
        } catch (ignorePresetSearchFolder) {}
    }

    function aeInstallPathConfigFiles() {
        var files = [];
        try {
            var local = $.getenv("LOCALAPPDATA");
            if (local) files.push(new File(local + "/WFV3/ae_install_paths.json"));
        } catch (ignoreLocalAeConfig) {}
        try {
            var roaming = $.getenv("APPDATA");
            if (roaming) files.push(new File(roaming + "/WFV3/ae_install_paths.json"));
        } catch (ignoreRoamingAeConfig) {}
        try {
            files.push(new File(Folder.userData.fsName + "/WFV3/ae_install_paths.json"));
        } catch (ignoreUserAeConfig) {}
        return files;
    }

    function readAeInstallPaths() {
        var paths = [];
        var seen = {};
        var files = aeInstallPathConfigFiles();
        for (var i = 0; i < files.length; i++) {
            var file = files[i];
            if (!file || !file.exists) continue;
            try {
                file.open("r");
                var text = file.read();
                file.close();
                var data = parseObjectText(text, null);
                var list = data && data.installations ? data.installations : data;
                if (!list || !list.length) continue;
                for (var j = 0; j < list.length; j++) {
                    var raw = typeof list[j] === "string" ? list[j] : (list[j] && list[j].path);
                    if (!raw) continue;
                    var key = String(raw).toLowerCase();
                    if (seen[key]) continue;
                    seen[key] = true;
                    paths.push(String(raw));
                }
            } catch (ignoreReadAeInstallConfig) {
                try { file.close(); } catch (ignoreCloseAeInstallConfig) {}
            }
        }
        return paths;
    }

    function addFxPresetSearchFolders(items, seenPresetPaths) {
        var counter = { count: 0, max: 4000 };
        try {
            var configuredAePaths = readAeInstallPaths();
            for (var c = 0; c < configuredAePaths.length; c++) {
                addFxPresetSearchFolder(new Folder(configuredAePaths[c] + "/Presets"), "AE Preset", items, seenPresetPaths, counter);
                addFxPresetSearchFolder(new Folder(configuredAePaths[c] + "/Support Files/Presets"), "AE Preset", items, seenPresetPaths, counter);
            }
        } catch (ignoreConfiguredAePaths) {}
        try {
            var docsAdobe = new Folder(Folder.myDocuments.fsName + "/Adobe");
            if (docsAdobe.exists) {
                var aeFolders = docsAdobe.getFiles(function (f) {
                    return f instanceof Folder && /After Effects/i.test(f.name);
                });
                for (var i = 0; i < aeFolders.length; i++) {
                    addFxPresetSearchFolder(new Folder(aeFolders[i].fsName + "/User Presets"), "User Preset", items, seenPresetPaths, counter);
                }
            }
        } catch (ignoreDocumentsPresets) {}
        try {
            addFxPresetSearchFolder(new Folder("C:/Program Files/Adobe/Adobe After Effects 2025/Support Files/Presets"), "AE 2025 Preset", items, seenPresetPaths, counter);
        } catch (ignoreExactAe2025Presets) {}
        try {
            var windowsAdobe = new Folder("C:/Program Files/Adobe");
            if (windowsAdobe.exists) {
                var installedAeFolders = windowsAdobe.getFiles(function (f) {
                    return f instanceof Folder && /Adobe After Effects/i.test(f.name);
                });
                for (var w = 0; w < installedAeFolders.length; w++) {
                    addFxPresetSearchFolder(new Folder(installedAeFolders[w].fsName + "/Support Files/Presets"), "AE Preset", items, seenPresetPaths, counter);
                }
            }
        } catch (ignoreWindowsAePresets) {}
        try {
            addFxPresetSearchFolder(new Folder(Folder.userData.fsName + "/Adobe/After Effects/User Presets"), "User Preset", items, seenPresetPaths, counter);
        } catch (ignoreUserDataPresets) {}
        try {
            addFxPresetSearchFolder(new Folder(Folder.appPackage.fsName + "/Presets"), "AE Preset", items, seenPresetPaths, counter);
        } catch (ignoreAppPackagePresets) {}
        try {
            addFxPresetSearchFolder(new Folder(Folder.startup.fsName + "/Presets"), "AE Preset", items, seenPresetPaths, counter);
        } catch (ignoreStartupPresets) {}
    }

    function getFxControlItems(payload) {
        payload = payload || {};
        var effectResult = getInstalledEffects();
        var items = effectResult.data && effectResult.data.items ? effectResult.data.items : [];
        var seenPresetPaths = {};
        var presets = [
            fxPresetItem("Wizard Reverse V5", extensionFileFromPayload("assets/" + QUICK_REVERSE_PRESET, payload), "Built-in FFX"),
            fxPresetItem("Wizard Remap V1", extensionFileFromPayload("assets/" + QUICK_REMAP_PRESET, payload), "Built-in FFX"),
            fxPresetItem("Motion Tiles", extensionFileFromPayload("assets/" + MOTION_TILES_PRESET, payload), "Built-in FFX"),
            fxPresetItem("Deep Glow", extensionFileFromPayload("assets/" + DEEP_GLOW_PRESET, payload), "Built-in FFX")
        ];
        for (var p = 0; p < presets.length; p++) {
            if (presets[p]) pushFxPresetItem(items, presets[p].displayName, new File(presets[p].path), presets[p].category, seenPresetPaths);
        }
        try {
            var fav = favoriteItems("ffx");
            for (var i = 0; i < fav.files.length; i++) {
                if (fav.files[i] && fav.files[i].exists) {
                    pushFxPresetItem(items, decodeURI(fav.names[i] || fav.files[i].name || "FFX Preset"), fav.files[i], "Favourite FFX", seenPresetPaths);
                }
            }
        } catch (ignoreFavoriteFxControlItems) {}
        addFxPresetSearchFolders(items, seenPresetPaths);
        items.sort(function (a, b) {
            return String(a.displayName).toLowerCase() > String(b.displayName).toLowerCase() ? 1 : -1;
        });
        return ok("", { items: items });
    }

    function getLayerSelectionState() {
        var comp = app.project.activeItem;
        if (!(comp instanceof CompItem)) {
            return ok("", { count: 0, compId: 0 });
        }
        var count = 0;
        try {
            count = comp.selectedLayers ? comp.selectedLayers.length : 0;
        } catch (ignoreSelectionCount) {
            count = 0;
        }
        return ok("", { count: count, compId: comp.id || 0 });
    }

    function applyInstalledEffect(payload) {
        payload = payload || {};
        var matchName = String(payload.matchName || "");
        var label = String(payload.displayName || payload.name || matchName || "Effect");
        if (!matchName) throw new Error("Select an effect first.");
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select one or more layers first.");
        var selected = selectedLayersCopy(comp);
        var applied = 0;
        app.beginUndoGroup("Apply " + label);
        try {
            for (var i = 0; i < selected.length; i++) {
                try {
                    var effects = selected[i].property("ADBE Effect Parade");
                    if (effects && effects.addProperty(matchName)) applied++;
                } catch (ignoreLayerEffect) {}
            }
        } finally {
            app.endUndoGroup();
        }
        if (applied === 0) throw new Error(label + " could not be applied to the selected layer(s).");
        return ok("Added " + label + " to " + applied + " layer(s).");
    }

    function motionTileCenterProperty(effect) {
        if (!effect) return null;
        try {
            var direct = effect.property("Tile Center");
            if (direct) return direct;
        } catch (ignoreDirectTileCenter) {}
        try {
            for (var i = 1; i <= effect.numProperties; i++) {
                var prop = effect.property(i);
                if (prop && /tile\s*center/i.test(String(prop.name || ""))) return prop;
            }
        } catch (ignoreTileCenterScan) {}
        return null;
    }

    function syncMotionTileCenterToAnchor(layer, beforeEffectCount) {
        try {
            var anchor = layer.property("ADBE Transform Group").property("ADBE Anchor Point").value;
            if (!anchor || anchor.length < 2) return false;
            var effects = layer.property("ADBE Effect Parade");
            if (!effects) return false;
            function tryEffect(effect) {
                if (!effect) return false;
                var effectName = String(effect.name || "");
                var matchName = String(effect.matchName || "");
                if (!/motion\s*tile/i.test(effectName) && !/repetile/i.test(matchName)) return false;
                var center = motionTileCenterProperty(effect);
                if (!center || !center.setValue) return false;
                center.setValue([anchor[0], anchor[1]]);
                return true;
            }
            for (var i = effects.numProperties; i >= Math.max(1, beforeEffectCount + 1); i--) {
                if (tryEffect(effects.property(i))) return true;
            }
            for (var j = effects.numProperties; j >= 1; j--) {
                if (tryEffect(effects.property(j))) return true;
            }
        } catch (ignoreMotionTileCenter) {}
        return false;
    }

    function shouldSyncMotionTileCenter(label, presetFile) {
        var text = String(label || "");
        try { if (presetFile) text += " " + String(presetFile.name || "") + " " + String(presetFile.fsName || ""); } catch (ignorePresetName) {}
        return /motion\s*tiles?/i.test(text);
    }

    function applyPresetFileToSelected(label, presetFile, syncTileCenter) {
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select one or more layers first.");
        if (!presetFile || !presetFile.exists) throw new Error(label + " preset is missing.");
        syncTileCenter = syncTileCenter || shouldSyncMotionTileCenter(label, presetFile);
        var selected = selectedLayersCopy(comp);
        var applied = 0;
        var centered = 0;
        app.beginUndoGroup("Apply " + label);
        try {
            for (var i = 0; i < selected.length; i++) {
                try {
                    var effects = selected[i].property("ADBE Effect Parade");
                    var beforeEffectCount = effects ? effects.numProperties : 0;
                    var originalTime = comp.time;
                    comp.time = selected[i].inPoint;
                    try {
                        selected[i].applyPreset(presetFile);
                    } finally {
                        comp.time = originalTime;
                    }
                    if (syncTileCenter && syncMotionTileCenterToAnchor(selected[i], beforeEffectCount)) centered++;
                    applied++;
                } catch (ignorePresetLayer) {}
            }
        } finally {
            app.endUndoGroup();
        }
        if (applied === 0) throw new Error(label + " could not be applied to the selected layer(s).");
        try { addRecentEffect(fileDisplayName(presetFile)); } catch (ignoreRecentPreset) {}
        return ok("Added " + label + " to " + applied + " layer(s)." + (centered ? " Synced Tile Center to Anchor Point." : ""));
    }

    function applyFxControlItem(payload) {
        payload = payload || {};
        if (payload.type === "preset" || payload.path) {
            var file = payload.path ? new File(String(payload.path)) : null;
            return applyPresetFileToSelected(String(payload.displayName || payload.name || "FFX Preset"), file);
        }
        return applyInstalledEffect(payload);
    }

    function motionTilesPreset(payload) {
        payload = payload || {};
        return applyPresetFileToSelected("Motion Tiles", extensionFileFromPayload("assets/" + MOTION_TILES_PRESET, payload), true);
    }

    function selectOnlyLayer(comp, targetLayer) {
        try {
            for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
            targetLayer.selected = true;
        } catch (ignoreSelectOnlyLayer) {}
    }

    function restoreSelectedLayers(comp, layers) {
        try {
            for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
            for (var j = 0; j < layers.length; j++) {
                try { layers[j].selected = true; } catch (ignoreRestoreSelectedLayer) {}
            }
        } catch (ignoreRestoreSelectedLayers) {}
    }

    function secondsToTimecode(seconds, fps) {
        var totalFrames = Math.floor(seconds * fps);
        var h = Math.floor(totalFrames / (fps * 3600));
        var m = Math.floor((totalFrames % (fps * 3600)) / (fps * 60));
        var s = Math.floor((totalFrames % (fps * 60)) / fps);
        var f = Math.floor(totalFrames % fps);
        function pad(n) { return (n < 10 ? "0" : "") + n; }
        return pad(h) + ":" + pad(m) + ":" + pad(s) + ":" + pad(f);
    }

    function timecodeToSeconds(tc, fps) {
        var parts = String(tc || "").split(":");
        if (parts.length !== 4) return 0;
        var h = parseInt(parts[0], 10) || 0;
        var m = parseInt(parts[1], 10) || 0;
        var s = parseInt(parts[2], 10) || 0;
        var f = parseInt(parts[3], 10) || 0;
        return h * 3600 + m * 60 + s + (f / fps);
    }

    function quickPropKey(prop, prefix, index) {
        var label = "";
        try { label = prop.matchName || prop.name || ""; } catch (ignoreName) {}
        return (prefix || "") + "/" + index + ":" + label;
    }

    function quickKeySignature(prop) {
        var parts = [];
        try {
            for (var k = 1; k <= prop.numKeys; k++) {
                parts.push((Math.round(prop.keyTime(k) * 1000000) / 1000000) + "=" + quickValueSignature(prop.keyValue(k)));
            }
        } catch (ignoreKeys) {}
        return parts.join(",");
    }

    function quickValueSignature(value) {
        if (isArray(value)) {
            var parts = [];
            for (var i = 0; i < value.length; i++) parts.push(quickValueSignature(value[i]));
            return "[" + parts.join("|") + "]";
        }
        var n = parseFloat(value);
        if (!isNaN(n)) return String(Math.round(n * 1000000) / 1000000);
        return String(value);
    }

    function collectKeySignatures(group, map, prefix) {
        if (!group || !group.numProperties) return;
        for (var i = 1; i <= group.numProperties; i++) {
            var prop = null;
            try { prop = group.property(i); } catch (ignoreProp) {}
            if (!prop) continue;
            var key = quickPropKey(prop, prefix, i);
            try {
                if (prop.propertyType === PropertyType.PROPERTY && prop.numKeys && prop.numKeys > 0) {
                    map[key] = quickKeySignature(prop);
                }
            } catch (ignoreSignature) {}
            try {
                if (prop.numProperties && prop.numProperties > 0) collectKeySignatures(prop, map, key);
            } catch (ignoreChildren) {}
        }
    }

    function captureQuickKey(prop, keyIndex) {
        var data = { time: prop.keyTime(keyIndex), value: prop.keyValue(keyIndex) };
        try { data.inEase = captureEaseArray(prop.keyInTemporalEase(keyIndex)); } catch (ignoreInEase) {}
        try { data.outEase = captureEaseArray(prop.keyOutTemporalEase(keyIndex)); } catch (ignoreOutEase) {}
        try { data.inType = prop.keyInInterpolationType(keyIndex); } catch (ignoreInType) {}
        try { data.outType = prop.keyOutInterpolationType(keyIndex); } catch (ignoreOutType) {}
        try { data.temporalContinuous = prop.keyTemporalContinuous(keyIndex); } catch (ignoreTemporalContinuous) {}
        try { data.temporalAutoBezier = prop.keyTemporalAutoBezier(keyIndex); } catch (ignoreTemporalAutoBezier) {}
        try { data.spatialContinuous = prop.keySpatialContinuous(keyIndex); } catch (ignoreSpatialContinuous) {}
        try { data.spatialAutoBezier = prop.keySpatialAutoBezier(keyIndex); } catch (ignoreSpatialAutoBezier) {}
        try { data.spatialInTangent = prop.keyInSpatialTangent(keyIndex); } catch (ignoreSpatialInA) {
            try { data.spatialInTangent = prop.keyInSpatialTangents(keyIndex); } catch (ignoreSpatialInB) {}
        }
        try { data.spatialOutTangent = prop.keyOutSpatialTangent(keyIndex); } catch (ignoreSpatialOutA) {
            try { data.spatialOutTangent = prop.keyOutSpatialTangents(keyIndex); } catch (ignoreSpatialOutB) {}
        }
        try { data.roving = prop.keyRoving(keyIndex); } catch (ignoreRoving) {}
        return data;
    }

    function scaledEaseArray(easeData, prop, scale) {
        var out = [];
        if (!easeData) return out;
        var dim = easeData.length;
        try { dim = propertyDimension(prop); } catch (ignoreDim) {}
        for (var i = 0; i < dim; i++) {
            var item = easeData[Math.min(i, easeData.length - 1)] || {};
            out.push(new KeyframeEase((item.speed || 0) * scale, item.influence || 0.1));
        }
        return out;
    }

    function stretchPropertyKeyframes(prop, rangeStart, rangeEnd) {
        if (!prop || prop.numKeys < 2) return false;
        var range = rangeEnd - rangeStart;
        if (range <= 0.0001) return false;
        var keys = [];
        for (var k = 1; k <= prop.numKeys; k++) keys.push(captureQuickKey(prop, k));
        var oldStart = keys[0].time;
        var oldEnd = keys[keys.length - 1].time;
        var oldRange = oldEnd - oldStart;
        if (oldRange <= 0.0001) return false;
        var speedScale = oldRange / range;
        while (prop.numKeys > 0) prop.removeKey(1);
        for (var i = 0; i < keys.length; i++) {
            var ratio = (keys[i].time - oldStart) / oldRange;
            var newTime = rangeStart + (ratio * range);
            prop.setValueAtTime(newTime, keys[i].value);
        }
        for (var e = 0; e < keys.length; e++) {
            var restoreRatio = (keys[e].time - oldStart) / oldRange;
            var restoreTime = rangeStart + (restoreRatio * range);
            var keyIndex = e + 1;
            try {
                var nearest = prop.nearestKeyIndex(restoreTime);
                if (nearest > 0) keyIndex = nearest;
            } catch (ignoreNearest) {}
            try {
                if (typeof keys[e].inType !== "undefined" && typeof keys[e].outType !== "undefined") {
                    prop.setInterpolationTypeAtKey(keyIndex, keys[e].inType, keys[e].outType);
                }
            } catch (ignoreTypeApply) {}
            try {
                var inEase = scaledEaseArray(keys[e].inEase, prop, speedScale);
                var outEase = scaledEaseArray(keys[e].outEase, prop, speedScale);
                if (inEase.length && outEase.length) prop.setTemporalEaseAtKey(keyIndex, inEase, outEase);
            } catch (ignoreEaseApply) {}
            try {
                if (typeof keys[e].temporalContinuous !== "undefined") prop.setTemporalContinuousAtKey(keyIndex, keys[e].temporalContinuous);
            } catch (ignoreTemporalContinuousApply) {}
            try {
                if (typeof keys[e].temporalAutoBezier !== "undefined") prop.setTemporalAutoBezierAtKey(keyIndex, keys[e].temporalAutoBezier);
            } catch (ignoreTemporalAutoBezierApply) {}
            try {
                if (keys[e].spatialInTangent && keys[e].spatialOutTangent) prop.setSpatialTangentsAtKey(keyIndex, keys[e].spatialInTangent, keys[e].spatialOutTangent);
            } catch (ignoreSpatialTangentsApply) {}
            try {
                if (typeof keys[e].spatialContinuous !== "undefined") prop.setSpatialContinuousAtKey(keyIndex, keys[e].spatialContinuous);
            } catch (ignoreSpatialContinuousApply) {}
            try {
                if (typeof keys[e].spatialAutoBezier !== "undefined") prop.setSpatialAutoBezierAtKey(keyIndex, keys[e].spatialAutoBezier);
            } catch (ignoreSpatialAutoBezierApply) {}
            try {
                if (typeof keys[e].roving !== "undefined") prop.setRovingAtKey(keyIndex, keys[e].roving);
            } catch (ignoreRovingApply) {}
        }
        return true;
    }

    function restoreStretchedQuickKey(prop, data, keyIndex, speedScale) {
        try {
            if (typeof data.inType !== "undefined" && typeof data.outType !== "undefined") {
                prop.setInterpolationTypeAtKey(keyIndex, data.inType, data.outType);
            }
        } catch (ignoreTypeApply) {}
        try {
            var inEase = scaledEaseArray(data.inEase, prop, speedScale);
            var outEase = scaledEaseArray(data.outEase, prop, speedScale);
            if (inEase.length && outEase.length) prop.setTemporalEaseAtKey(keyIndex, inEase, outEase);
        } catch (ignoreEaseApply) {}
        try {
            if (typeof data.temporalContinuous !== "undefined") prop.setTemporalContinuousAtKey(keyIndex, data.temporalContinuous);
        } catch (ignoreTemporalContinuousApply) {}
        try {
            if (typeof data.temporalAutoBezier !== "undefined") prop.setTemporalAutoBezierAtKey(keyIndex, data.temporalAutoBezier);
        } catch (ignoreTemporalAutoBezierApply) {}
        try {
            if (data.spatialInTangent && data.spatialOutTangent) prop.setSpatialTangentsAtKey(keyIndex, data.spatialInTangent, data.spatialOutTangent);
        } catch (ignoreSpatialTangentsApply) {}
        try {
            if (typeof data.spatialContinuous !== "undefined") prop.setSpatialContinuousAtKey(keyIndex, data.spatialContinuous);
        } catch (ignoreSpatialContinuousApply) {}
        try {
            if (typeof data.spatialAutoBezier !== "undefined") prop.setSpatialAutoBezierAtKey(keyIndex, data.spatialAutoBezier);
        } catch (ignoreSpatialAutoBezierApply) {}
        try {
            if (typeof data.roving !== "undefined") prop.setRovingAtKey(keyIndex, data.roving);
        } catch (ignoreRovingApply) {}
    }

    function stretchPropertyKeyframesByIndexes(prop, keyIndexes, rangeStart, rangeEnd) {
        if (!prop || !keyIndexes || keyIndexes.length < 2) return false;
        var range = rangeEnd - rangeStart;
        if (range <= 0.0001) return false;
        keyIndexes = sortedKeyIndexes(keyIndexes);
        var keys = [];
        for (var k = 0; k < keyIndexes.length; k++) {
            var idx = parseInt(keyIndexes[k], 10);
            if (idx >= 1 && idx <= prop.numKeys) keys.push(captureQuickKey(prop, idx));
        }
        if (keys.length < 2) return false;
        var oldStart = keys[0].time;
        var oldEnd = keys[keys.length - 1].time;
        var oldRange = oldEnd - oldStart;
        if (oldRange <= 0.0001) return false;
        var speedScale = oldRange / range;
        for (var r = keyIndexes.length - 1; r >= 0; r--) {
            var removeIndex = parseInt(keyIndexes[r], 10);
            if (removeIndex >= 1 && removeIndex <= prop.numKeys) {
                try { prop.removeKey(removeIndex); } catch (ignoreRemoveSelectedKey) {}
            }
        }
        var newTimes = [];
        for (var i = 0; i < keys.length; i++) {
            var ratio = (keys[i].time - oldStart) / oldRange;
            var newTime = rangeStart + (ratio * range);
            newTimes.push(newTime);
            prop.setValueAtTime(newTime, keys[i].value);
        }
        for (var e = 0; e < keys.length; e++) {
            var keyIndex = 1;
            try {
                var nearest = prop.nearestKeyIndex(newTimes[e]);
                if (nearest > 0) keyIndex = nearest;
            } catch (ignoreNearest) {}
            restoreStretchedQuickKey(prop, keys[e], keyIndex, speedScale);
        }
        return true;
    }

    function stretchSelectedKeyframesInGroup(group, rangeStart, rangeEnd, prefix) {
        if (!group || !group.numProperties) return 0;
        var count = 0;
        for (var i = 1; i <= group.numProperties; i++) {
            var prop = null;
            try { prop = group.property(i); } catch (ignoreProp) {}
            if (!prop) continue;
            try {
                if (prop.propertyType === PropertyType.PROPERTY && prop.numKeys && prop.numKeys >= 2) {
                    var keys = selectedKeyIndexes(prop);
                    if (keys.length >= 2 && stretchPropertyKeyframesByIndexes(prop, keys, rangeStart, rangeEnd)) count++;
                }
            } catch (ignoreStretchSelected) {}
            try {
                if (prop.numProperties && prop.numProperties > 0) count += stretchSelectedKeyframesInGroup(prop, rangeStart, rangeEnd, quickPropKey(prop, prefix, i));
            } catch (ignoreChildren) {}
        }
        return count;
    }

    function stretchChangedKeysInGroup(group, before, rangeStart, rangeEnd, prefix) {
        if (!group || !group.numProperties) return 0;
        var count = 0;
        for (var i = 1; i <= group.numProperties; i++) {
            var prop = null;
            try { prop = group.property(i); } catch (ignoreProp) {}
            if (!prop) continue;
            var key = quickPropKey(prop, prefix, i);
            try {
                if (prop.propertyType === PropertyType.PROPERTY && prop.numKeys && prop.numKeys >= 2) {
                    var signature = quickKeySignature(prop);
                    if (before[key] !== signature && stretchPropertyKeyframes(prop, rangeStart, rangeEnd)) count++;
                }
            } catch (ignoreStretch) {}
            try {
                if (prop.numProperties && prop.numProperties > 0) count += stretchChangedKeysInGroup(prop, before, rangeStart, rangeEnd, key);
            } catch (ignoreChildren) {}
        }
        return count;
    }

    function stretchQuickReverseKeyframes(layer, before) {
        return stretchChangedKeysInGroup(layer, before || {}, layer.inPoint, layer.outPoint, "");
    }

    function stretchAllKeyframesInGroup(group, rangeStart, rangeEnd, prefix) {
        if (!group || !group.numProperties) return 0;
        var count = 0;
        for (var i = 1; i <= group.numProperties; i++) {
            var prop = null;
            try { prop = group.property(i); } catch (ignoreProp) {}
            if (!prop) continue;
            var key = quickPropKey(prop, prefix, i);
            try {
                if (prop.propertyType === PropertyType.PROPERTY && prop.numKeys && prop.numKeys >= 2) {
                    if (stretchPropertyKeyframes(prop, rangeStart, rangeEnd)) count++;
                }
            } catch (ignoreStretch) {}
            try {
                if (prop.numProperties && prop.numProperties > 0) count += stretchAllKeyframesInGroup(prop, rangeStart, rangeEnd, key);
            } catch (ignoreChildren) {}
        }
        return count;
    }

    function stretchSelectedKeyframesToLayer() {
        var comp = activeComp("Open a comp and select layer(s) first.");
        requireSelected(comp, "Select the layer(s) with keyframes to stretch.");
        var selected = selectedLayersCopy(comp);
        var count = 0;
        app.beginUndoGroup("Stretch Keyframes To Layer");
        try {
            for (var i = 0; i < selected.length; i++) {
                count += stretchSelectedKeyframesInGroup(selected[i], selected[i].inPoint, selected[i].outPoint, "");
            }
            if (count === 0) {
                for (var j = 0; j < selected.length; j++) {
                    count += stretchAllKeyframesInGroup(selected[j], selected[j].inPoint, selected[j].outPoint, "");
                }
            }
        } finally {
            app.endUndoGroup();
        }
        if (count === 0) throw new Error("No stretchable keyframes found on selected layer(s).");
        return ok("Stretched keyframes on " + count + " property group(s).");
    }

    function prepareQuickReverseLayer(layer, presetType) {
        if (presetType !== "remap") return;
        try {
            if (layer.canSetTimeRemapEnabled && !layer.timeRemapEnabled) layer.timeRemapEnabled = true;
        } catch (ignoreTimeRemapEnable) {}
    }

    function quickReverse(payload) {
        var comp = activeComp();
        requireSelected(comp);
        payload = payload || {};
        var presetType = payload.preset === "remap" ? "remap" : "reverse";
        var presetName = presetType === "remap" ? QUICK_REMAP_PRESET : QUICK_REVERSE_PRESET;
        var presetLabel = presetType === "remap" ? "Wizard Remap V1" : "Wizard Reverse V5";
        var presetFile = null;
        if (payload.path) {
            presetFile = new File(String(payload.path));
            presetLabel = payload.name || fileDisplayName(presetFile);
            presetName = fileDisplayName(presetFile);
        } else {
            presetFile = extensionFileFromPayload("assets/" + presetName, payload);
            if (!presetFile.exists) {
                var fallbackFile = presetFallbackFile(presetName);
                if (fallbackFile.exists) presetFile = fallbackFile;
            }
        }
        if (!presetFile.exists) throw new Error(presetLabel + " preset is missing: " + presetName);
        var appliedCount = 0;
        var stretchedCount = 0;
        app.beginUndoGroup(presetLabel);
        try {
            var selected = selectedLayersCopy(comp);
            for (var l = 0; l < selected.length; l++) {
                try {
                    var beforeKeys = {};
                    collectKeySignatures(selected[l], beforeKeys, "");
                    var originalTime = comp.time;
                    try {
                        selectOnlyLayer(comp, selected[l]);
                        comp.time = selected[l].inPoint;
                        prepareQuickReverseLayer(selected[l], presetType);
                        selected[l].applyPreset(presetFile);
                    } finally {
                        comp.time = originalTime;
                    }
                    stretchedCount += stretchQuickReverseKeyframes(selected[l], beforeKeys);
                    appliedCount++;
                } catch (effectError) {}
            }
            restoreSelectedLayers(comp, selected);
        } finally {
            try { restoreSelectedLayers(comp, selected); } catch (ignoreRestoreQuickSelection) {}
            app.endUndoGroup();
        }
        if (appliedCount === 0) throw new Error(presetLabel + " could not be applied.");
        try { addRecentEffect(presetName); } catch (ignoreRecentEffect) {}
        return ok("Done adding " + presetLabel + ".");
    }

    function getQuickReversePresets() {
        var items = [
            { name: "Wizard Reverse V5", preset: "reverse", path: "", canDelete: false },
            { name: "Wizard Remap V1", preset: "remap", path: "", canDelete: false }
        ];
        var customFiles = loadData(QUICK_REVERSE_CUSTOM_FILE);
        for (var i = 0; i < customFiles.length; i++) {
            items.push({ name: fileDisplayName(customFiles[i]), preset: "custom", path: customFiles[i].fsName, customIndex: i, canDelete: true });
        }
        return ok("", { items: items });
    }

    function addQuickReversePreset() {
        var ffxFile = File.openDialog("Choose reverse FFX preset", "FFX Presets:*.ffx", false);
        if (!ffxFile) return getQuickReversePresets();
        var files = loadData(QUICK_REVERSE_CUSTOM_FILE);
        var exists = false;
        for (var i = 0; i < files.length; i++) {
            if (files[i].fsName === ffxFile.fsName) exists = true;
        }
        if (!exists) {
            files.push(ffxFile);
            saveData(QUICK_REVERSE_CUSTOM_FILE, files);
        }
        return getQuickReversePresets();
    }

    function removeQuickReversePreset(payload) {
        payload = payload || {};
        var index = parseInt(payload.index, 10);
        var files = loadData(QUICK_REVERSE_CUSTOM_FILE);
        if (index >= 0 && index < files.length) {
            files.splice(index, 1);
            saveData(QUICK_REVERSE_CUSTOM_FILE, files);
        }
        return getQuickReversePresets();
    }

    function precompSelected() {
        var comp = activeComp();
        requireSelected(comp);
        var selectedLayers = selectedLayersCopy(comp);
        var names = getNextSequentialNumericNames(selectedLayers.length);
        app.beginUndoGroup("Correct Staircase Pre-comp");
        try {
            selectedLayers.sort(function (a, b) { return b.index - a.index; });
            for (var i = 0; i < selectedLayers.length; i++) {
                var layer = selectedLayers[i];
                var originalIndex = layer.index;
                var oldIn = layer.inPoint;
                var oldOut = layer.outPoint;
                var oldStart = layer.startTime;
                var newComp = comp.layers.precompose([layer.index], names[i], true);
                newComp.duration = oldOut - oldIn;
                if (newComp.numLayers > 0) {
                    newComp.layer(1).startTime = oldStart - oldIn;
                    newComp.layer(1).inPoint = 0;
                    newComp.layer(1).outPoint = oldOut - oldIn;
                }
                var precompLayer = comp.layer(originalIndex);
                if (precompLayer) {
                    precompLayer.startTime = oldIn;
                    precompLayer.inPoint = oldIn;
                    precompLayer.outPoint = oldOut;
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Pre-composed " + selectedLayers.length + " layer(s).");
    }

    function precompAll() {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        var minIn = selected[0].inPoint;
        var maxOut = selected[0].outPoint;
        var indices = [];
        var timing = [];
        var token = "__WFV3PC_" + (new Date().getTime()) + "_";
        for (var i = 0; i < selected.length; i++) {
            indices.push(selected[i].index);
            if (selected[i].inPoint < minIn) minIn = selected[i].inPoint;
            if (selected[i].outPoint > maxOut) maxOut = selected[i].outPoint;
            timing.push({
                index: selected[i].index,
                token: token + i + "__",
                name: selected[i].name,
                inPoint: selected[i].inPoint,
                outPoint: selected[i].outPoint,
                startTime: selected[i].startTime
            });
        }
        var firstPrecompIndex = Math.min.apply(Math, indices);
        app.beginUndoGroup("Single Pre-Comp");
        try {
            for (var mark = 0; mark < timing.length; mark++) {
                try { comp.layer(timing[mark].index).name = timing[mark].name + " " + timing[mark].token; } catch (ignoreMarkPrecompLayer) {}
            }
            var newComp = comp.layers.precompose(indices, getNextNumericCompName(), true);
            newComp.duration = maxOut - minIn;
            for (var j = 1; j <= newComp.numLayers; j++) {
                var nested = newComp.layer(j);
                var data = null;
                for (var n = 0; n < timing.length; n++) {
                    if (String(nested.name).indexOf(timing[n].token) !== -1) {
                        data = timing[n];
                        break;
                    }
                }
                if (data) {
                    nested.name = data.name;
                    nested.startTime = data.startTime - minIn;
                    nested.inPoint = Math.max(0, data.inPoint - minIn);
                    nested.outPoint = Math.min(newComp.duration, data.outPoint - minIn);
                } else {
                    nested.startTime = nested.startTime - minIn;
                    nested.inPoint = Math.max(0, nested.inPoint - minIn);
                    nested.outPoint = Math.min(newComp.duration, nested.outPoint - minIn);
                }
            }
            var precompLayer = comp.layer(firstPrecompIndex);
            if (precompLayer) {
                precompLayer.startTime = minIn;
                precompLayer.inPoint = minIn;
                precompLayer.outPoint = maxOut;
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Pre-composed selection into one comp.");
    }

    function textAnimation(payload) {
        var comp = activeComp();
        requireSelected(comp);
        var isShiftHeld = !!payload.shiftKey;
        var selected = selectedLayersCopy(comp);
        var changed = 0;
        var glowPreset = extensionFileFromPayload("assets/" + DEEP_GLOW_PRESET, payload);
        app.beginUndoGroup("Text Animation and Deep Glow");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                var snapTime = layer.inPoint;
                var f = comp.frameDuration;
                if (isShiftHeld) {
                    if (!(layer.source instanceof CompItem)) continue;
                    try {
                        if (glowPreset && glowPreset.exists) {
                            layer.applyPreset(glowPreset);
                        } else {
                            var dg = layer.property("Effects").addProperty("Deep Glow");
                            dg.property("Radius").setValue(1012);
                            dg.property("Exposure").setValue(0.82);
                            dg.property("Threshold").setValue(50);
                            dg.property("Blend Mode").setValue(2);
                            dg.property("Unmult").setValue(true);
                            try { layer.property("Effects").addProperty("BCC Shadow"); } catch (ignoreFallbackShadow) {}
                        }
                        changed++;
                    } catch (ignoreGlow) {}
                } else if (layer.matchName === "ADBE Text Layer") {
                    var textProp = layer.property("ADBE Text Properties");
                    var anims = textProp.property("ADBE Text Animators");
                    var animator = anims.addProperty("ADBE Text Animator");
                    animator.name = "Track & Fade";
                    var props = animator.property("ADBE Text Animator Properties");
                    var tracking = props.addProperty("ADBE Text Tracking Amount");
                    var opacity = props.addProperty("ADBE Text Opacity");
                    tracking.setValueAtTime(snapTime, 0);
                    tracking.setValueAtTime(snapTime + (30 * f), 5);
                    opacity.setValueAtTime(snapTime, 0);
                    opacity.setValueAtTime(snapTime + (9 * f), 100);
                    opacity.setValueAtTime(snapTime + (27 * f), 100);
                    opacity.setValueAtTime(snapTime + (30 * f), 0);
                    changed++;
                }
            }
        } finally {
            app.endUndoGroup();
        }
        if (isShiftHeld && changed === 0) throw new Error("Glow requires selected pre-composed layers. Pre-compose text before adding glow.");
        return ok((isShiftHeld ? "Glow" : "Text animation") + " applied to " + changed + " layer(s).");
    }

    function getGlowSelectionState() {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        var precompCount = 0;
        for (var i = 0; i < selected.length; i++) {
            if (isPrecomp(selected[i])) precompCount++;
        }
        return ok("", {
            total: selected.length,
            precompCount: precompCount,
            allPrecomp: selected.length > 0 && precompCount === selected.length,
            hasNonPrecomp: precompCount < selected.length
        });
    }

    function textAnimationIndex(payload) {
        var index = parseInt(payload && payload.index, 10);
        var maxIndex = parseInt(payload && payload.maxIndex, 10);
        if (isNaN(maxIndex) || maxIndex < 1) maxIndex = 99;
        if (isNaN(index) || index < 1 || index > maxIndex) throw new Error("Choose a text animation from this pack.");
        return index;
    }

    function textAnimationPackName(payload) {
        var packName = "";
        try { packName = String(payload && payload.packName || ""); } catch (ignoreTextPackName) {}
        packName = packName.replace(/^\s+|\s+$/g, "");
        return packName || "Wizard Text Animation";
    }

    function textAnimationUsePresetGlow(payload) {
        try {
            if (payload && payload.usePresetGlow === false) return false;
        } catch (ignorePresetGlowPayload) {}
        return true;
    }

    function textAnimationUseFadeOutPreset(payload) {
        try {
            if (payload && payload.useFadeOutPreset === false) return false;
        } catch (ignoreFadeOutPresetPayload) {}
        return true;
    }

    function textAnimationShouldStripGlow(withGlow, payload) {
        if (withGlow) {
            try {
                if (payload && payload.stripGlowBeforePreset === false) return false;
            } catch (ignoreStripBeforePresetPayload) {}
            return textAnimationUsePresetGlow(payload);
        }
        try {
            if (payload && payload.stripGlowWithoutGlow === false) return false;
        } catch (ignoreStripWithoutGlowPayload) {}
        return true;
    }

    function textAnimationSourceFile(payload) {
        var relativePath = "assets/text-animation/Text Animation WorkFlowEnhancer.aep";
        try {
            if (payload && payload.sourceProject) relativePath = String(payload.sourceProject);
        } catch (ignoreTextAnimationSourcePayload) {}
        var file = extensionFileFromPayload(relativePath, payload);
        if (!file || !file.exists) throw new Error("Text Animation source project is missing.");
        return file;
    }

    function textAnimationGlowPresetFile(index, payload) {
        var preset = extensionFileFromPayload("assets/text-animation/Text Animation " + index + ".ffx", payload);
        if (!preset || !preset.exists) throw new Error("Missing glow preset: Text Animation " + index + ".ffx");
        return preset;
    }

    function applyTextAnimationGlowPreset(layer, index, payload) {
        if (!layer) return "";
        if (!textAnimationUsePresetGlow(payload)) return "";
        var preset = textAnimationGlowPresetFile(index, payload);
        var comp = null;
        try { comp = layer.containingComp; } catch (ignoreContainingComp) {}
        if (comp) {
            try {
                for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
                layer.selected = true;
            } catch (ignoreSelectBeforePreset) {}
        }
        layer.applyPreset(preset);
        return preset.name;
    }

    function textAnimationFadeOutPresetFile(payload) {
        var preset = extensionFileFromPayload("assets/text-animation/fade out text animation.ffx", payload);
        if (!preset || !preset.exists) throw new Error("Missing fade-out preset: fade out text animation.ffx");
        return preset;
    }

    function textAnimationUsesFadeOutPreset(index) {
        return index === 2 || index === 3 || index === 4;
    }

    function applyTextAnimationFadeOutPreset(layer, payload) {
        if (!layer) return "";
        var preset = textAnimationFadeOutPresetFile(payload);
        var comp = null;
        try { comp = layer.containingComp; } catch (ignoreFadeContainingComp) {}
        if (comp) {
            try {
                for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
                layer.selected = true;
            } catch (ignoreSelectBeforeFadePreset) {}
        }
        layer.applyPreset(preset);
        return preset.name;
    }

    function textAnimationLibraryItems(folder) {
        var items = [];
        if (!folder) return items;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            var parent = item.parentFolder;
            while (parent) {
                if (parent === folder) {
                    items.push(item);
                    break;
                }
                var nextParent = null;
                try { nextParent = parent.parentFolder; } catch (ignoreParentWalk) {}
                if (!nextParent || nextParent === parent) break;
                parent = nextParent;
            }
        }
        return items;
    }

    function textAnimationCandidateNames(index, payload) {
        var upper = "TEXT ANIMATION " + index;
        var title = "Text Animation " + index;
        var names = [];
        // Prefer the rendered wrapper comps first. The uppercase comps inside this AEP are often
        // nested/pre-comp text rigs, so picking them first drops the outer effects/glow.
        names.push(title);
        names.push(title + " Comp 1");
        names.push(upper + " Comp 1");
        names.push(title + " Pre Comp");
        names.push(upper + " Pre Comp");
        names.push(upper);
        if (payload && payload.compName) names.push(String(payload.compName));
        names.push("Pre-comp " + index);
        return uniqueTextAnimationNames(names);
    }

    function uniqueTextAnimationNames(names) {
        var unique = [];
        for (var i = 0; i < names.length; i++) {
            var name = String(names[i] || "");
            if (!name) continue;
            var exists = false;
            for (var j = 0; j < unique.length; j++) {
                if (unique[j] === name) { exists = true; break; }
            }
            if (!exists) unique.push(name);
        }
        return unique;
    }

    function textAnimationNameMatchesIndex(name, index) {
        var upper = String(name || "").toUpperCase();
        var token = "TEXT ANIMATION " + index;
        return upper.indexOf(token) !== -1 && upper.indexOf(".MP4") === -1;
    }

    function textAnimationCompEffectScore(comp, seen) {
        if (!(comp instanceof CompItem)) return 0;
        var key = projectItemKey(comp);
        if (seen[key]) return 0;
        seen[key] = true;
        var score = 0;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (!layer) continue;
            var effects = null;
            try { effects = layer.property("ADBE Effect Parade"); } catch (ignoreScoreFx) {}
            if (!effects) {
                try { effects = layer.property("Effects"); } catch (ignoreScoreFxByName) {}
            }
            if (effects) {
                try { score += effects.numProperties * 8; } catch (ignoreFxCount) {}
                for (var e = 1; e <= effects.numProperties; e++) {
                    try { if (isGlowEffect(effects.property(e))) score += 60; } catch (ignoreGlowScore) {}
                }
            }
            try { if (String(layer.name || "").toLowerCase().indexOf("glow") !== -1) score += 30; } catch (ignoreGlowLayerScore) {}
            try { if (layer.source instanceof CompItem) score += 4 + textAnimationCompEffectScore(layer.source, seen); } catch (ignoreNestedScore) {}
        }
        return score;
    }

    function textAnimationCompNameScore(comp, index, payload) {
        var name = String(comp && comp.name || "");
        var lower = name.toLowerCase();
        var title = ("Text Animation " + index).toLowerCase();
        var upper = ("TEXT ANIMATION " + index).toLowerCase();
        var score = 0;
        var names = textAnimationCandidateNames(index, payload);
        for (var n = 0; n < names.length; n++) {
            if (name === names[n]) { score += 10000 - (n * 150); break; }
        }
        if (lower === title) score += 3000;
        if (lower === upper) score += 1200;
        if (lower.indexOf(title) !== -1 || lower.indexOf(upper) !== -1) score += 800;
        if (lower.indexOf(".mp4") !== -1) score -= 20000;
        if (lower.indexOf("preview") !== -1) score -= 1000;
        return score;
    }

    function findTextAnimationCompInItems(items, index, payload) {
        var best = null;
        var bestScore = -999999;
        for (var i = 0; i < items.length; i++) {
            var item = items[i];
            if (!(item instanceof CompItem)) continue;
            var matches = false;
            var names = textAnimationCandidateNames(index, payload);
            for (var n = 0; n < names.length; n++) {
                if (item.name === names[n]) { matches = true; break; }
            }
            if (!matches) matches = textAnimationNameMatchesIndex(item.name, index);
            if (!matches) continue;
            var score = textAnimationCompNameScore(item, index, payload) + textAnimationCompEffectScore(item, {});
            if (score > bestScore) {
                bestScore = score;
                best = item;
            }
        }
        return best;
    }

    function projectItemIdMap() {
        var map = {};
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            try { map[item.id] = true; } catch (ignoreId) {}
        }
        return map;
    }

    function projectItemsNotIn(before) {
        var items = [];
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            var known = false;
            try { known = !!before[item.id]; } catch (ignoreKnown) {}
            if (!known) items.push(item);
        }
        return items;
    }


    function projectItemKey(item) {
        if (!item) return "missing";
        try { return "id:" + item.id; } catch (ignoreProjectItemId) {}
        try { return "name:" + item.name + ":" + item.typeName; } catch (ignoreProjectItemName) {}
        return String(item);
    }

    function markProjectItem(map, item) {
        if (!item) return;
        map[projectItemKey(item)] = true;
    }

    function isProjectItemMarked(map, item) {
        return !!(item && map[projectItemKey(item)]);
    }

    function itemInsideFolder(item, folder) {
        if (!item || !folder) return false;
        var parent = null;
        try { parent = item.parentFolder; } catch (ignoreItemParent) {}
        while (parent) {
            if (parent === folder) return true;
            var nextParent = null;
            try { nextParent = parent.parentFolder; } catch (ignoreParentWalk2) {}
            if (!nextParent || nextParent === parent) break;
            parent = nextParent;
        }
        return false;
    }

    function folderHasMarkedDescendant(folder, map) {
        if (!(folder instanceof FolderItem)) return false;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item !== folder && isProjectItemMarked(map, item) && itemInsideFolder(item, folder)) return true;
        }
        return false;
    }

    function collectProjectItemDependencies(item, map, seen) {
        if (!item) return;
        var key = projectItemKey(item);
        if (seen[key]) return;
        seen[key] = true;
        markProjectItem(map, item);
        if (item instanceof CompItem) {
            for (var i = 1; i <= item.numLayers; i++) {
                var layer = item.layer(i);
                try { if (layer && layer.source) collectProjectItemDependencies(layer.source, map, seen); } catch (ignoreLayerSourceCollect) {}
            }
        }
    }

    function moveMarkedItemsFromFolderToFolder(sourceFolder, destinationFolder, keepMap) {
        if (!sourceFolder || !destinationFolder) return 0;
        var moved = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item === destinationFolder || item === sourceFolder) continue;
            if (isProjectItemMarked(keepMap, item) && itemInsideFolder(item, sourceFolder)) {
                try { item.parentFolder = destinationFolder; moved++; } catch (ignoreMoveMarkedItem) {}
            }
        }
        return moved;
    }

    function removeImportedTempItems(sourceFolder, keepMap) {
        if (!sourceFolder) return 0;
        var removed = 0;
        for (var pass = 0; pass < 25; pass++) {
            var changed = false;
            for (var i = app.project.numItems; i >= 1; i--) {
                var item = app.project.item(i);
                if (!item || item === sourceFolder) continue;
                if (!itemInsideFolder(item, sourceFolder)) continue;
                if (isProjectItemMarked(keepMap, item)) continue;
                if (item instanceof FolderItem && folderHasMarkedDescendant(item, keepMap)) continue;
                try { item.remove(); removed++; changed = true; } catch (ignoreRemoveTempItem) {}
            }
            if (!changed) break;
        }
        try {
            if (!folderHasMarkedDescendant(sourceFolder, keepMap)) {
                sourceFolder.remove();
                removed++;
            }
        } catch (ignoreRemoveTempFolder) {}
        return removed;
    }

    function textAnimationSafeFolderToken(text) {
        var token = String(text || "Text Animation")
            .replace(/[\r\n\t]+/g, " ")
            .replace(/[\\\/:*?"<>|]+/g, " ")
            .replace(/\s+/g, " ")
            .replace(/^\s+|\s+$/g, "");
        if (!token) token = "Text Animation";
        if (token.length > 44) token = token.substring(0, 44).replace(/\s+$/g, "");
        return token;
    }

    function makeTextAnimationDestinationFolder(index, withGlow, payload) {
        var base = "WF " + textAnimationSafeFolderToken(textAnimationPackName(payload)) + " " + index + (withGlow ? " Glow" : " No Glow");
        var name = base;
        var tries = 1;
        var exists = true;
        while (exists && tries < 100) {
            exists = false;
            for (var i = 1; i <= app.project.numItems; i++) {
                var item = app.project.item(i);
                if (item instanceof FolderItem && item.name === name) { exists = true; break; }
            }
            if (exists) { tries++; name = base + " " + tries; }
        }
        return app.project.items.addFolder(name);
    }

    function importTextAnimationLibrary(payload) {
        var source = textAnimationSourceFile(payload);
        var before = projectItemIdMap();
        var imported = app.project.importFile(new ImportOptions(source));
        var importedItems = projectItemsNotIn(before);
        var folder = imported instanceof FolderItem ? imported : null;
        if (!folder) {
            for (var i = 0; i < importedItems.length; i++) {
                if (importedItems[i] instanceof FolderItem) {
                    folder = importedItems[i];
                    break;
                }
            }
        }
        if (!folder) {
            folder = app.project.items.addFolder("WF Text Animation Import Temp");
            for (var j = 0; j < importedItems.length; j++) {
                try { importedItems[j].parentFolder = folder; } catch (ignoreParentImported) {}
            }
        }
        try { folder.name = "WF Text Animation Import Temp"; } catch (ignoreRenameLibrary) {}
        return { folder: folder, items: importedItems };
    }

    function textAnimationSourceBundle(index, payload) {
        var imported = importTextAnimationLibrary(payload);
        var items = textAnimationLibraryItems(imported.folder);
        var comp = findTextAnimationCompInItems(items, index, payload);
        if (!comp) {
            try { removeImportedTempItems(imported.folder, {}); } catch (ignoreCleanupMissingTextComp) {}
            throw new Error("Could not find Text Animation " + index + " in the source project.");
        }
        return { folder: imported.folder, items: items, comp: comp };
    }

    function duplicateTextAnimationComp(comp, suffix, map, copiedItems) {
        if (!(comp instanceof CompItem)) return comp;
        var key = projectItemKey(comp);
        if (map[key]) return map[key];
        var copy = comp.duplicate();
        try { copy.name = comp.name + suffix; } catch (ignoreCopyName) {}
        map[key] = copy;
        if (copiedItems) copiedItems.push(copy);
        for (var i = 1; i <= copy.numLayers; i++) {
            var layer = copy.layer(i);
            if (layer && layer.source instanceof CompItem) {
                var nested = duplicateTextAnimationComp(layer.source, suffix, map, copiedItems);
                try { layer.replaceSource(nested, false); } catch (ignoreReplaceNested) {}
            }
        }
        return copy;
    }

    function isGlowOrShadowEffect(effect) {
        var text = "";
        try { text += String(effect.name || ""); } catch (ignoreFxName) {}
        try { text += " " + String(effect.matchName || ""); } catch (ignoreFxMatch) {}
        text = text.toLowerCase();
        return text.indexOf("deep glow") !== -1 ||
            text.indexOf("glow") !== -1 ||
            text.indexOf("pedg") !== -1 ||
            text.indexOf("drop shadow") !== -1 ||
            text.indexOf("shadow") !== -1;
    }

    function isGlowEffect(effect) {
        return isGlowOrShadowEffect(effect);
    }

    function stripGlowFromLayer(layer) {
        var removed = 0;
        var effects = null;
        try { effects = layer.property("ADBE Effect Parade"); } catch (ignoreEffects) {}
        if (!effects) {
            try { effects = layer.property("Effects"); } catch (ignoreEffectsByName) {}
        }
        if (effects) {
            for (var i = effects.numProperties; i >= 1; i--) {
                var effect = effects.property(i);
                if (effect && isGlowOrShadowEffect(effect)) {
                    try {
                        effect.remove();
                        removed++;
                    } catch (ignoreRemoveGlowEffect) {}
                }
            }
        }
        return removed;
    }

    function stripGlowFromComp(comp, seen) {
        if (!(comp instanceof CompItem)) return 0;
        var key = "";
        try { key = "id:" + comp.id; } catch (ignoreStripId) { key = "name:" + comp.name; }
        if (seen[key]) return 0;
        seen[key] = true;
        var removed = 0;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            removed += stripGlowFromLayer(layer);
            if (layer && layer.source instanceof CompItem) {
                removed += stripGlowFromComp(layer.source, seen);
            }
        }
        return removed;
    }

    function textAnimationInsertTime(comp) {
        if (comp.selectedLayers && comp.selectedLayers.length > 0) {
            var selected = selectedLayersCopy(comp);
            var minIn = selected[0].inPoint;
            for (var i = 1; i < selected.length; i++) {
                if (selected[i].inPoint < minIn) minIn = selected[i].inPoint;
            }
            return minIn;
        }
        return comp.time;
    }


    function textAnimationSafeName(obj) {
        try { return String(obj && obj.name || ""); } catch (ignoreSafeName) {}
        return "";
    }

    function textAnimationCustomText(payload) {
        var text = "";
        try { text = String(payload && payload.customText || ""); } catch (ignoreCustomText) { text = ""; }
        text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/^\s+|\s+$/g, "");
        if (text.length > 120) text = text.substring(0, 120);
        return text;
    }

    function normalizeTextAnimationDefaultText(text) {
        var value = String(text || "");
        var compact = value.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
        if (/^BY\s+BH4VYAFX(?:\s+\d+)?$/i.test(compact)) return "BY WIZARD";
        return value;
    }

    function textAnimationCustomItemName(text, fallback) {
        var name = String(text || fallback || "Text Animation")
            .replace(/[\r\n\t]+/g, " ")
            .replace(/[\\\/:*?"<>|]+/g, " ")
            .replace(/\s+/g, " ")
            .replace(/^\s+|\s+$/g, "");
        if (!name) name = String(fallback || "Text Animation");
        if (name.length > 80) name = name.substring(0, 80).replace(/\s+$/g, "");
        return name;
    }

    function textAnimationTextDocumentProperty(layer) {
        try {
            if (!layer || layer.matchName !== "ADBE Text Layer") return null;
            return layer.property("ADBE Text Properties").property("ADBE Text Document");
        } catch (ignoreTextDocumentProperty) {}
        return null;
    }

    function textAnimationDefaultTextScore(layer, text, index) {
        var upper = "";
        try { upper += String(text || "").toUpperCase(); } catch (ignoreTextScoreText) {}
        try { upper += " " + String(layer && layer.name || "").toUpperCase(); } catch (ignoreTextScoreLayerName) {}
        var token = "TEXT ANIMATION";
        var exactToken = "TEXT ANIMATION " + index;
        var score = 0;
        if (upper.indexOf(exactToken) !== -1) score += 100;
        if (upper.indexOf(token) !== -1) score += 70;
        if (upper.indexOf("BY WIZARD") !== -1) score += 30;
        if (upper.indexOf("WIZARD") !== -1) score += 20;
        if (upper.indexOf("BY BH4VYAFX") !== -1) score += 30;
        return score;
    }

    function textAnimationCreditText(layer, text, index) {
        var upper = "";
        try { upper += String(text || "").toUpperCase(); } catch (ignoreCreditText) {}
        try { upper += " " + String(layer && layer.name || "").toUpperCase(); } catch (ignoreCreditLayerName) {}
        return (upper.indexOf("WIZARD") !== -1 || upper.indexOf("BH4VYAFX") !== -1) && upper.indexOf("TEXT ANIMATION " + index) === -1 && upper.indexOf("TEXT ANIMATION") === -1;
    }

    function setTextAnimationLayerText(layer, value) {
        var prop = textAnimationTextDocumentProperty(layer);
        if (!prop) return false;
        try {
            var doc = prop.value;
            doc.text = value;
            prop.setValue(doc);
            return true;
        } catch (ignoreSetTextAnimationDoc) {}
        return false;
    }

    function applyTextAnimationCustomTextPass(comp, customText, index, seen, fallback, result) {
        if (!(comp instanceof CompItem)) return;
        var key = projectItemKey(comp);
        if (seen[key]) return;
        seen[key] = true;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (!layer) continue;
            var textProp = textAnimationTextDocumentProperty(layer);
            if (textProp) {
                result.textLayers++;
                var currentText = "";
                try { currentText = String(textProp.value.text || ""); } catch (ignoreCurrentText) {}
                var score = textAnimationDefaultTextScore(layer, currentText, index);
                var clearCredit = !fallback && score > 0 && textAnimationCreditText(layer, currentText, index);
                var shouldReplace = fallback ? result.updatedTextLayers === 0 : score > 0;
                if (shouldReplace) {
                    if (setTextAnimationLayerText(layer, clearCredit ? "" : customText)) {
                        if (clearCredit) result.clearedCreditLayers++;
                        else result.updatedTextLayers++;
                        if (!clearCredit) {
                            try { layer.name = textAnimationCustomItemName(customText, layer.name); } catch (ignoreRenameTextLayer) {}
                        }
                    }
                }
            }
            try {
                if (layer.source instanceof CompItem) {
                    applyTextAnimationCustomTextPass(layer.source, customText, index, seen, fallback, result);
                }
            } catch (ignoreNestedCustomText) {}
        }
    }

    function applyTextAnimationCustomText(comp, customText, index) {
        var result = { updatedTextLayers: 0, clearedCreditLayers: 0, textLayers: 0 };
        if (!customText) return result;
        applyTextAnimationCustomTextPass(comp, customText, index, {}, false, result);
        if (result.updatedTextLayers === 0 && result.textLayers > 0) {
            applyTextAnimationCustomTextPass(comp, customText, index, {}, true, result);
        }
        return result;
    }

    function textAnimationLayerLabel(text, layerName, compName, number) {
        var label = String(layerName || "").replace(/^\s+|\s+$/g, "");
        var textLabel = String(text || "").replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
        if (textLabel) label = textLabel;
        if (!label) label = "Text Layer " + number;
        if (compName) label += " (" + compName + ")";
        return label;
    }

    function collectTextAnimationTextLayers(comp, seen, layers) {
        if (!(comp instanceof CompItem)) return;
        var key = projectItemKey(comp);
        if (seen[key]) return;
        seen[key] = true;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (!layer) continue;
            var prop = textAnimationTextDocumentProperty(layer);
            if (prop) {
                var text = "";
                try { text = String(prop.value.text || ""); } catch (ignoreCollectTextDoc) {}
                text = normalizeTextAnimationDefaultText(text);
                layers.push({
                    slot: layers.length,
                    compName: textAnimationSafeName(comp),
                    layerName: textAnimationSafeName(layer),
                    text: text,
                    label: textAnimationLayerLabel(text, textAnimationSafeName(layer), textAnimationSafeName(comp), layers.length + 1)
                });
            }
        }
    }

    function collectTextAnimationTextLayerRefs(comp, seen, layers) {
        if (!(comp instanceof CompItem)) return;
        var key = projectItemKey(comp);
        if (seen[key]) return;
        seen[key] = true;
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (!layer) continue;
            if (textAnimationTextDocumentProperty(layer)) layers.push(layer);
        }
    }

    function inspectTextAnimationTextLayers(payload) {
        payload = payload || {};
        var index = textAnimationIndex(payload);
        var sourceBundle = null;
        var layers = [];
        app.beginUndoGroup("Inspect Text Animation Text Layers");
        try {
            sourceBundle = textAnimationSourceBundle(index, payload);
            collectTextAnimationTextLayers(sourceBundle.comp, {}, layers);
            try { removeImportedTempItems(sourceBundle.folder, {}); } catch (ignoreCleanupTextInspect) {}
        } finally {
            app.endUndoGroup();
        }
        if (!layers.length) {
            layers.push({ slot: 0, compName: "", layerName: "Text Layer 1", text: "", label: "Text Layer 1" });
        }
        return ok("Text layers ready.", { index: index, layers: layers });
    }

    function textAnimationLayerValues(payload) {
        var raw = null;
        try { raw = payload && payload.textLayerValues; } catch (ignoreLayerValues) { raw = null; }
        if (!isArray(raw)) return null;
        var values = [];
        for (var i = 0; i < raw.length; i++) {
            if (typeof raw[i] === "undefined" || raw[i] === null) {
                values.push(null);
                continue;
            }
            var text = String(raw[i]).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
            if (text.length > 120) text = text.substring(0, 120);
            values.push(normalizeTextAnimationDefaultText(text));
        }
        return values;
    }

    function applyTextAnimationLayerValues(comp, values) {
        var result = { updatedTextLayers: 0, textLayers: 0 };
        if (!values || !values.length) return result;
        var layers = [];
        collectTextAnimationTextLayerRefs(comp, {}, layers);
        result.textLayers = layers.length;
        for (var i = 0; i < layers.length && i < values.length; i++) {
            if (values[i] === null) continue;
            try {
                var layer = layers[i];
                if (setTextAnimationLayerText(layer, values[i])) {
                    result.updatedTextLayers++;
                    var itemName = textAnimationCustomItemName(values[i], layer.name);
                    if (itemName) {
                        try { layer.name = itemName; } catch (ignoreRenameOverrideLayer) {}
                    }
                }
            } catch (ignoreApplyTextLayerValue) {}
        }
        return result;
    }

    function textAnimationEffectGroup(layer) {
        var effects = null;
        try { effects = layer.property("ADBE Effect Parade"); } catch (ignoreEffectsMatch) {}
        if (!effects) {
            try { effects = layer.property("Effects"); } catch (ignoreEffectsName) {}
        }
        return effects;
    }

    function textAnimationPropKey(prop) {
        var key = "";
        try { key += String(prop.matchName || ""); } catch (ignoreMatchName) {}
        try { key += "|" + String(prop.name || ""); } catch (ignoreName) {}
        try { key += "|" + String(prop.propertyIndex || ""); } catch (ignoreIndex) {}
        return key || String(Math.random());
    }

    function collectTextAnimationKeyedProperties(group, list, seen) {
        if (!group) return;
        var key = textAnimationPropKey(group);
        if (seen[key]) return;
        seen[key] = true;
        try {
            if (group.propertyType === PropertyType.PROPERTY) {
                try {
                    if (group.numKeys && group.numKeys > 0) list.push(group);
                } catch (ignoreNumKeys) {}
                return;
            }
        } catch (ignorePropertyType) {}
        var count = 0;
        try { count = group.numProperties || 0; } catch (ignoreNumProps) {}
        for (var i = 1; i <= count; i++) {
            try { collectTextAnimationKeyedProperties(group.property(i), list, seen); } catch (ignoreChildProp) {}
        }
    }

    function captureTextAnimationKey(prop, keyIndex) {
        var data = { time: 0, value: null };
        try { data.time = prop.keyTime(keyIndex); } catch (ignoreKeyTime) {}
        try { data.value = prop.keyValue(keyIndex); } catch (ignoreKeyValue) {}
        try { data.inInterpolation = prop.keyInInterpolationType(keyIndex); } catch (ignoreInInterp) {}
        try { data.outInterpolation = prop.keyOutInterpolationType(keyIndex); } catch (ignoreOutInterp) {}
        try { data.inEase = prop.keyInTemporalEase(keyIndex); } catch (ignoreInEase) {}
        try { data.outEase = prop.keyOutTemporalEase(keyIndex); } catch (ignoreOutEase) {}
        try { data.temporalContinuous = prop.keyTemporalContinuous(keyIndex); } catch (ignoreTemporalContinuous) {}
        try { data.temporalAutoBezier = prop.keyTemporalAutoBezier(keyIndex); } catch (ignoreTemporalAuto) {}
        try { data.spatialContinuous = prop.keySpatialContinuous(keyIndex); } catch (ignoreSpatialContinuous) {}
        try { data.spatialAutoBezier = prop.keySpatialAutoBezier(keyIndex); } catch (ignoreSpatialAuto) {}
        try { data.inSpatialTangent = prop.keyInSpatialTangent(keyIndex); } catch (ignoreInSpatial) {}
        try { data.outSpatialTangent = prop.keyOutSpatialTangent(keyIndex); } catch (ignoreOutSpatial) {}
        try { data.roving = prop.keyRoving(keyIndex); } catch (ignoreRoving) {}
        return data;
    }

    function restoreTextAnimationKeySettings(prop, keyIndex, data) {
        try {
            if (typeof data.inInterpolation !== "undefined" && typeof data.outInterpolation !== "undefined") {
                prop.setInterpolationTypeAtKey(keyIndex, data.inInterpolation, data.outInterpolation);
            }
        } catch (ignoreRestoreInterp) {}
        try {
            if (data.inEase && data.outEase) prop.setTemporalEaseAtKey(keyIndex, data.inEase, data.outEase);
        } catch (ignoreRestoreEase) {}
        try {
            if (typeof data.temporalContinuous !== "undefined") prop.setTemporalContinuousAtKey(keyIndex, data.temporalContinuous);
        } catch (ignoreRestoreTemporalContinuous) {}
        try {
            if (typeof data.temporalAutoBezier !== "undefined") prop.setTemporalAutoBezierAtKey(keyIndex, data.temporalAutoBezier);
        } catch (ignoreRestoreTemporalAuto) {}
        try {
            if (typeof data.spatialContinuous !== "undefined") prop.setSpatialContinuousAtKey(keyIndex, data.spatialContinuous);
        } catch (ignoreRestoreSpatialContinuous) {}
        try {
            if (typeof data.spatialAutoBezier !== "undefined") prop.setSpatialAutoBezierAtKey(keyIndex, data.spatialAutoBezier);
        } catch (ignoreRestoreSpatialAuto) {}
        try {
            if (data.inSpatialTangent && data.outSpatialTangent) prop.setSpatialTangentsAtKey(keyIndex, data.inSpatialTangent, data.outSpatialTangent);
        } catch (ignoreRestoreSpatialTangents) {}
        try {
            if (typeof data.roving !== "undefined") prop.setRovingAtKey(keyIndex, data.roving);
        } catch (ignoreRestoreRoving) {}
    }

    function textAnimationLayerOpacityProperty(layer) {
        if (!layer) return null;
        var transform = null;
        try { transform = layer.property("ADBE Transform Group"); } catch (ignoreTransformGroup) {}
        if (!transform) {
            try { transform = layer.property("Transform"); } catch (ignoreTransformByName) {}
        }
        if (!transform) return null;
        var opacity = null;
        try { opacity = transform.property("ADBE Opacity"); } catch (ignoreOpacityMatch) {}
        if (!opacity) {
            try { opacity = transform.property("Opacity"); } catch (ignoreOpacityName) {}
        }
        return opacity;
    }

    function moveSingleTextAnimationPropertyKeyframesToOutPoint(property, layer, comp) {
        var result = { movedKeys: 0, movedProperties: 0, offset: 0 };
        if (!property || !layer || !comp) return result;
        var nk = 0;
        try { nk = property.numKeys || 0; } catch (ignoreSinglePropKeyCount) {}
        if (nk < 1) return result;

        var minTime = 999999;
        var maxTime = -999999;
        for (var k = 1; k <= nk; k++) {
            try {
                var kt = property.keyTime(k);
                if (kt < minTime) minTime = kt;
                if (kt > maxTime) maxTime = kt;
            } catch (ignoreSingleKeyTime) {}
        }
        if (maxTime < 0 || minTime === 999999) return result;

        var frame = 0;
        try { frame = comp.frameDuration || 0; } catch (ignoreSingleFrameDuration) {}
        if (!frame || frame < 0) frame = 0;
        var inPoint = 0;
        var outPoint = 0;
        try { inPoint = layer.inPoint; } catch (ignoreSingleInPoint) {}
        try { outPoint = layer.outPoint; } catch (ignoreSingleOutPoint) {}
        if (!outPoint || outPoint <= inPoint) {
            try { outPoint = comp.duration; } catch (ignoreSingleCompDuration) {}
        }

        // Fade-out presets must finish at the layer end, not at the in point.
        // Put the last opacity key on the last visible frame so the fade is visible in AE.
        var targetLatest = outPoint - frame;
        if (targetLatest < inPoint) targetLatest = outPoint;
        if (targetLatest < inPoint) targetLatest = inPoint;
        var offset = targetLatest - maxTime;
        if (Math.abs(offset) < 0.0001) return result;
        if ((minTime + offset) < inPoint) offset = inPoint - minTime;
        result.offset = offset;

        var records = [];
        for (var r = 1; r <= nk; r++) {
            try { records.push(captureTextAnimationKey(property, r)); } catch (ignoreCaptureSingleKey) {}
        }
        if (!records.length) return result;
        for (var removeIndex = nk; removeIndex >= 1; removeIndex--) {
            try { property.removeKey(removeIndex); } catch (ignoreRemoveSingleKey) {}
        }
        for (var a = 0; a < records.length; a++) {
            var data = records[a];
            var newTime = data.time + offset;
            if (newTime < 0) newTime = 0;
            try {
                property.setValueAtTime(newTime, data.value);
                var newIndex = property.nearestKeyIndex(newTime);
                restoreTextAnimationKeySettings(property, newIndex, data);
                result.movedKeys++;
            } catch (ignoreSetSingleMovedKey) {}
        }
        result.movedProperties = result.movedKeys > 0 ? 1 : 0;
        return result;
    }

    function moveTextAnimationFadeOutOpacityToOutPoint(layer, comp) {
        var opacity = textAnimationLayerOpacityProperty(layer);
        return moveSingleTextAnimationPropertyKeyframesToOutPoint(opacity, layer, comp);
    }

    function moveTextAnimationGlowKeyframesToOutPoint(layer, comp) {
        var result = { movedKeys: 0, movedProperties: 0, offset: 0 };
        if (!layer || !comp) return result;
        var effects = textAnimationEffectGroup(layer);
        if (!effects) return result;
        var props = [];
        collectTextAnimationKeyedProperties(effects, props, {});
        if (!props.length) return result;

        var minTime = 999999;
        var maxTime = -999999;
        for (var i = 0; i < props.length; i++) {
            var prop = props[i];
            var numKeys = 0;
            try { numKeys = prop.numKeys || 0; } catch (ignoreCountKeys) {}
            for (var k = 1; k <= numKeys; k++) {
                try {
                    var kt = prop.keyTime(k);
                    if (kt < minTime) minTime = kt;
                    if (kt > maxTime) maxTime = kt;
                } catch (ignoreKeyTimeRead) {}
            }
        }
        if (maxTime < 0 || minTime === 999999) return result;

        var frame = 0;
        try { frame = comp.frameDuration || 0; } catch (ignoreFrameDuration) {}
        var inPoint = 0;
        var outPoint = 0;
        try { inPoint = layer.inPoint; } catch (ignoreInPoint) {}
        try { outPoint = layer.outPoint; } catch (ignoreOutPoint) {}
        if (!outPoint || outPoint <= inPoint) {
            try { outPoint = comp.duration; } catch (ignoreCompDuration) {}
        }
        // Keep the preset keyframe values/ease the same, but slide the whole preset keyframe block
        // so the last keyframe sits on the layer out point/last visible frame.
        var targetLatest = outPoint - frame;
        if (targetLatest < inPoint) targetLatest = outPoint;
        if (targetLatest < inPoint) targetLatest = inPoint;
        var offset = targetLatest - maxTime;
        if (Math.abs(offset) < 0.0001) return result;
        if ((minTime + offset) < inPoint) offset = inPoint - minTime;
        result.offset = offset;

        for (var p = 0; p < props.length; p++) {
            var property = props[p];
            var records = [];
            var nk = 0;
            try { nk = property.numKeys || 0; } catch (ignorePropKeyCount) {}
            if (!nk) continue;
            for (var r = 1; r <= nk; r++) {
                try { records.push(captureTextAnimationKey(property, r)); } catch (ignoreCaptureKey) {}
            }
            if (!records.length) continue;
            for (var removeIndex = nk; removeIndex >= 1; removeIndex--) {
                try { property.removeKey(removeIndex); } catch (ignoreRemoveKey) {}
            }
            for (var a = 0; a < records.length; a++) {
                var data = records[a];
                var newTime = data.time + offset;
                if (newTime < 0) newTime = 0;
                try {
                    property.setValueAtTime(newTime, data.value);
                    var newIndex = property.nearestKeyIndex(newTime);
                    restoreTextAnimationKeySettings(property, newIndex, data);
                    result.movedKeys++;
                } catch (ignoreSetMovedKey) {}
            }
            result.movedProperties++;
        }
        return result;
    }

    function importTextAnimationComp(payload) {
        payload = payload || {};
        var comp = activeComp("Open the comp where you want to import the text animation.");
        var index = textAnimationIndex(payload);
        var withGlow = payload.withGlow !== false;
        var packName = textAnimationPackName(payload);
        var layerValues = textAnimationLayerValues(payload);
        var customText = textAnimationCustomText(payload);
        if (!customText && layerValues) {
            for (var tv = 0; tv < layerValues.length; tv++) {
                if (layerValues[tv] && String(layerValues[tv]).replace(/^\s+|\s+$/g, "")) {
                    customText = String(layerValues[tv]).replace(/^\s+|\s+$/g, "");
                    break;
                }
            }
        }
        var customItemName = textAnimationCustomItemName(customText, "Text Animation " + index);
        var source = null;
        var sourceCopy = null;
        var sourceBundle = null;
        var destinationFolder = null;
        var copiedItems = [];
        var removedGlow = 0;
        var removedTempItems = 0;
        var appliedGlowPreset = "";
        var appliedFadeOutPreset = "";
        var glowKeyframeMove = { movedKeys: 0, movedProperties: 0, offset: 0 };
        var fadeOutKeyframeMove = { movedKeys: 0, movedProperties: 0, offset: 0 };
        var glowWarning = "";
        var fadeOutWarning = "";
        var customTextResult = { updatedTextLayers: 0, clearedCreditLayers: 0, textLayers: 0 };
        var keptItems = 0;
        var movedItems = 0;
        var start = 0;
        var layer = null;
        var sourceName = "";
        var sourceCopyName = "";
        var destinationFolderName = "";
        var layerName = "";
        app.beginUndoGroup("Import Text Animation");
        try {
            sourceBundle = textAnimationSourceBundle(index, payload);
            source = sourceBundle.comp;
            sourceName = textAnimationSafeName(source);
            var suffix = withGlow ? " [WF Glow Copy]" : " [WF No Glow Copy]";
            sourceCopy = duplicateTextAnimationComp(source, suffix, {}, copiedItems);
            if (layerValues && layerValues.length) {
                customTextResult = applyTextAnimationLayerValues(sourceCopy, layerValues);
            } else if (customText) {
                customTextResult = applyTextAnimationCustomText(sourceCopy, customText, index);
            }
            if (customText) {
                try { sourceCopy.name = customItemName + suffix; } catch (ignoreCustomTextCompName) {}
            }
            sourceCopyName = textAnimationSafeName(sourceCopy);
            destinationFolder = makeTextAnimationDestinationFolder(index, withGlow, payload);
            destinationFolderName = textAnimationSafeName(destinationFolder);
            var keepMap = {};
            markProjectItem(keepMap, destinationFolder);
            collectProjectItemDependencies(sourceCopy, keepMap, {});
            for (var c = 0; c < copiedItems.length; c++) {
                try { copiedItems[c].parentFolder = destinationFolder; } catch (ignoreMoveCopiedTextComp) {}
            }
            movedItems = moveMarkedItemsFromFolderToFolder(sourceBundle.folder, destinationFolder, keepMap);
            if (textAnimationShouldStripGlow(withGlow, payload)) {
                removedGlow = stripGlowFromComp(sourceCopy, {});
            }
            // Recollect after glow cleanup in case a disabled glow precomp/layer was removed later by AE.
            keepMap = {};
            markProjectItem(keepMap, destinationFolder);
            collectProjectItemDependencies(sourceCopy, keepMap, {});
            removedTempItems = removeImportedTempItems(sourceBundle.folder, keepMap);
            for (var k = 1; k <= app.project.numItems; k++) {
                if (isProjectItemMarked(keepMap, app.project.item(k))) keptItems++;
            }
            start = textAnimationInsertTime(comp);
            start = Math.max(0, Math.min(start, Math.max(0, comp.duration - comp.frameDuration)));
            layer = comp.layers.add(sourceCopy);
            layer.name = (customText ? customItemName : "Text Animation " + index) + (withGlow ? " [Glow]" : " [No Glow]");
            layerName = textAnimationSafeName(layer);
            layer.startTime = start;
            layer.inPoint = start;
            var endTime = Math.min(comp.duration, start + sourceCopy.duration);
            if (endTime <= start) endTime = Math.min(comp.duration, start + comp.frameDuration);
            layer.outPoint = endTime;
            if (withGlow && textAnimationUsePresetGlow(payload)) {
                var oldTime = comp.time;
                try { comp.time = start; } catch (ignoreSetCompTimeForPreset) {}
                try {
                    appliedGlowPreset = applyTextAnimationGlowPreset(layer, index, payload);
                    glowKeyframeMove = moveTextAnimationGlowKeyframesToOutPoint(layer, comp);
                } catch (glowError) {
                    glowWarning = glowError && glowError.message ? glowError.message : String(glowError);
                    if (glowWarning && glowWarning.toLowerCase && glowWarning.toLowerCase().indexOf("object is invalid") !== -1) {
                        glowWarning = "Glow preset could not finish on this layer.";
                    }
                }
                try { comp.time = oldTime; } catch (ignoreRestoreCompTimeForPreset) {}
            }
            if (textAnimationUseFadeOutPreset(payload) && textAnimationUsesFadeOutPreset(index)) {
                var oldFadeTime = comp.time;
                try { comp.time = start; } catch (ignoreSetCompTimeForFadePreset) {}
                try {
                    appliedFadeOutPreset = applyTextAnimationFadeOutPreset(layer, payload);
                    fadeOutKeyframeMove = moveTextAnimationFadeOutOpacityToOutPoint(layer, comp);
                } catch (fadeOutError) {
                    fadeOutWarning = fadeOutError && fadeOutError.message ? fadeOutError.message : String(fadeOutError);
                    if (fadeOutWarning && fadeOutWarning.toLowerCase && fadeOutWarning.toLowerCase().indexOf("object is invalid") !== -1) {
                        fadeOutWarning = "Fade-out preset could not finish on this layer.";
                    }
                }
                try { comp.time = oldFadeTime; } catch (ignoreRestoreCompTimeForFadePreset) {}
            }
            try {
                for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;
                layer.selected = true;
            } catch (ignoreSelectTextAnimation) {}
        } finally {
            app.endUndoGroup();
        }
        return ok("Imported " + packName + " " + index + (withGlow ? " with glow." : " without glow.") + " Only the selected comp/dependencies were kept.", {
            index: index,
            packName: packName,
            withGlow: withGlow,
            removedGlow: removedGlow,
            removedTempItems: removedTempItems,
            appliedGlowPreset: appliedGlowPreset,
            appliedFadeOutPreset: appliedFadeOutPreset,
            keptItems: keptItems,
            movedItems: movedItems,
            sourceName: sourceName,
            folderName: destinationFolderName,
            compName: sourceCopyName || textAnimationSafeName(sourceCopy),
            layerName: layerName || textAnimationSafeName(layer),
            customText: customText,
            updatedTextLayers: customTextResult.updatedTextLayers,
            clearedCreditLayers: customTextResult.clearedCreditLayers,
            startTime: start,
            glowKeyframesMoved: glowKeyframeMove.movedKeys,
            glowKeyframeProperties: glowKeyframeMove.movedProperties,
            glowKeyframeOffset: glowKeyframeMove.offset,
            fadeOutKeyframesMoved: fadeOutKeyframeMove.movedKeys,
            fadeOutKeyframeProperties: fadeOutKeyframeMove.movedProperties,
            fadeOutKeyframeOffset: fadeOutKeyframeMove.offset,
            glowWarning: glowWarning,
            fadeOutWarning: fadeOutWarning
        });
    }

    function motionBlur() {
        var comp = activeComp();
        var count = 0;
        app.beginUndoGroup("Smooth Motion Setup");
        try {
            comp.motionBlur = true;
            comp.frameBlending = true;
            if (comp.selectedLayers.length > 0) {
                var selected = selectedLayersCopy(comp);
                for (var i = 0; i < selected.length; i++) {
                    if (selected[i] instanceof AVLayer) {
                        selected[i].motionBlur = true;
                        selected[i].frameBlendingType = FrameBlendingType.PIXEL_MOTION;
                        count++;
                    }
                }
            } else {
                for (var j = 1; j <= comp.numLayers; j++) {
                    var layer = comp.layer(j);
                    if (layer instanceof AVLayer) {
                        layer.motionBlur = true;
                        layer.frameBlendingType = FrameBlendingType.PIXEL_MOTION;
                        count++;
                    }
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Motion blur/frame blend enabled for " + count + " layer(s).");
    }

    function addNullLayer(payload) {
        var comp = activeComp();
        requireSelected(comp);
        payload = payload || {};
        var perLayer = payload.mode === "perLayer";
        var selected = selectedLayersCopy(comp);
        var timing = selectedTiming(selected);
        app.beginUndoGroup("Add Null Layer");
        try {
            if (perLayer) {
                for (var i = 0; i < selected.length; i++) {
                    var itemNull = comp.layers.addNull();
                    itemNull.name = "Null - " + selected[i].name;
                    itemNull.inPoint = selected[i].inPoint;
                    itemNull.outPoint = selected[i].outPoint;
                    itemNull.moveBefore(selected[i]);
                }
            } else {
                var nullLayer = comp.layers.addNull();
                nullLayer.name = "Null";
                nullLayer.inPoint = timing.minIn;
                nullLayer.outPoint = timing.maxOut;
                nullLayer.moveBefore(selected[0]);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok(perLayer ? ("Added " + selected.length + " null layer(s).") : "Null layer added.");
    }

    function addAdjustmentLayer(payload) {
        var comp = activeComp();
        requireSelected(comp);
        payload = payload || {};
        var perLayer = payload.mode === "perLayer";
        var selected = selectedLayersCopy(comp);
        var timing = selectedTiming(selected);

        function layerSnapshot() {
            var beforeLayers = [];
            for (var b = 1; b <= comp.numLayers; b++) beforeLayers.push(comp.layer(b));
            return beforeLayers;
        }

        function findCreatedAdjustmentLayer(beforeLayers) {
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (layer && !layerInList(beforeLayers, layer)) return layer;
            }
            return null;
        }

        function createAdjustmentFromAeMenu() {
            var beforeLayers = layerSnapshot();
            var names = ["Adjustment Layer", "New Adjustment Layer"];
            var commandId = 0;
            for (var i = 0; i < names.length; i++) {
                try {
                    commandId = app.findMenuCommandId(names[i]);
                    if (commandId) break;
                } catch (ignoreAdjustmentCommandName) {}
            }
            if (!commandId) return null;
            try { comp.openInViewer(); } catch (ignoreViewer) {}
            app.executeCommand(commandId);
            return findCreatedAdjustmentLayer(beforeLayers);
        }

        function createAdjustmentLayer(name, inPoint, outPoint, beforeLayer) {
            var adjLayer = createAdjustmentFromAeMenu();
            if (!adjLayer) {
                adjLayer = comp.layers.addSolid([1, 1, 1], name || "Adjustment", comp.width, comp.height, comp.pixelAspect);
            }
            adjLayer.adjustmentLayer = true;
            adjLayer.name = name || "Adjustment";
            adjLayer.inPoint = inPoint;
            adjLayer.outPoint = outPoint;
            adjLayer.moveBefore(beforeLayer);
            return adjLayer;
        }

        app.beginUndoGroup("Add Adjustment Layer");
        try {
            if (perLayer) {
                for (var s = 0; s < selected.length; s++) {
                    createAdjustmentLayer("Adjustment - " + selected[s].name, selected[s].inPoint, selected[s].outPoint, selected[s]);
                }
            } else {
                createAdjustmentLayer("Adjustment", timing.minIn, timing.maxOut, selected[0]);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok(perLayer ? ("Added " + selected.length + " adjustment layer(s).") : "Adjustment layer added.");
    }

    function addCameraLayer() {
        var comp = activeComp("Open a composition first.");
        try { comp.openInViewer(); } catch (ignoreViewer) {}
        var names = ["Camera...", "Camera", "New Camera..."];
        var commandId = 0;
        for (var i = 0; i < names.length; i++) {
            try {
                commandId = app.findMenuCommandId(names[i]);
                if (commandId) break;
            } catch (ignoreCommandName) {}
        }
        if (!commandId) throw new Error("Could not open AE Camera Settings.");
        app.executeCommand(commandId);
        return ok("Camera Settings opened.");
    }

    function addSolidLayer(payload) {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        var timing = selectedTiming(selected);
        var color = payload.color || [1, 1, 1];
        var solidName = String(payload.name || "Solid");
        var width = parseInt(payload.width, 10) || comp.width;
        var height = parseInt(payload.height, 10) || comp.height;
        if (width < 1) width = comp.width;
        if (height < 1) height = comp.height;
        app.beginUndoGroup("Add Solid Layer");
        try {
            var solidLayer = comp.layers.addSolid(color, solidName, width, height, comp.pixelAspect);
            solidLayer.name = solidName;
            solidLayer.inPoint = timing.minIn;
            solidLayer.outPoint = timing.maxOut;
            solidLayer.moveBefore(selected[0]);
        } finally {
            app.endUndoGroup();
        }
        return ok("Solid layer added.");
    }

    function sequenceLayers() {
        var comp = activeComp();
        if (comp.selectedLayers.length < 2) throw new Error("Select 2 or more layers.");
        var layers = selectedLayersCopy(comp);
        app.beginUndoGroup("Sequence Layers Exact");
        try {
            layers.sort(function (a, b) { return b.index - a.index; });
            for (var j = 1; j < layers.length; j++) {
                var prevLayer = layers[j - 1];
                var currentLayer = layers[j];
                currentLayer.startTime = prevLayer.outPoint - (currentLayer.inPoint - currentLayer.startTime);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Sequenced " + layers.length + " layer(s).");
    }

    function getTextLayers() {
        var layerData = [];
        var proj = app.project;
        for (var i = 1; i <= proj.numItems; i++) {
            var item = proj.item(i);
            if (item instanceof CompItem) {
                for (var l = 1; l <= item.numLayers; l++) {
                    var lyr = item.layer(l);
                    if (lyr instanceof TextLayer) {
                        var txt = lyr.property("Source Text").value.text;
                        layerData.push({
                            id: i + ":" + l,
                            compIndex: i,
                            layerIndex: l,
                            compName: item.name,
                            name: lyr.name,
                            text: txt
                        });
                    }
                }
            }
        }
        return ok(layerData.length ? "" : "No Text Layers found.", { items: layerData });
    }

    function replaceTextLayers(payload) {
        var ids = payload.ids || [];
        var replacement = payload.text || "";
        if (!ids.length) throw new Error("Check at least one text layer.");
        var count = 0;
        app.beginUndoGroup("Multi-Text Replace");
        try {
            for (var i = 0; i < ids.length; i++) {
                var parts = String(ids[i]).split(":");
                if (parts.length !== 2) continue;
                var compIndex = parseInt(parts[0], 10);
                var layerIndex = parseInt(parts[1], 10);
                var comp = app.project.item(compIndex);
                if (!(comp instanceof CompItem) || layerIndex > comp.numLayers) continue;
                var currLyr = comp.layer(layerIndex);
                if (!(currLyr instanceof TextLayer)) continue;
                var srcProp = currLyr.property("Source Text");
                var doc = srcProp.value;
                doc.text = replacement;
                srcProp.setValue(doc);
                count++;
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Replaced " + count + " text layer(s).");
    }

    function fixLag() {
        try {
            app.executeCommand(2359);
            app.executeCommand(10200);
        } catch (err) {
            app.purge(PurgeTarget.ALL_CACHES);
        }
        return ok("Cache purge requested.");
    }

    function quickRender(templateName) {
        var project = app.project;
        var selectedItems = project.selection;
        if (!selectedItems || selectedItems.length === 0) throw new Error("Select a composition from the project panel first.");
        var comp = selectedItems[0];
        if (!(comp instanceof CompItem)) throw new Error("Select a Composition, not a folder or other item.");
        var rqItem = project.renderQueue.items.add(comp);
        var om = rqItem.outputModule(1);
        var templates = om.templates;
        var found = null;
        for (var i = 0; i < templates.length; i++) {
            if (templates[i] === templateName) {
                found = templates[i];
                break;
            }
        }
        if (!found) {
            rqItem.remove();
            throw new Error("No " + templateName + " template found. Create it in Output Module Templates first.");
        }
        try { rqItem.applyTemplate("Best Settings"); } catch (ignoreBest) {}
        try { om.applyTemplate(templateName); } catch (ignoreTemplate) {}
        om.file = new File(Folder.desktop.fsName + "/" + comp.name + ".mov");
        app.beginSuppressDialogs();
        try {
            project.renderQueue.render();
        } finally {
            app.endSuppressDialogs(false);
        }
        return ok("Render finished or queued with " + templateName + ".");
    }

    function sceneEditDetection() {
        var comp = app.project.activeItem;
        if (!comp || !comp.selectedLayers || comp.selectedLayers.length === 0) {
            throw new Error("Select a video layer first.");
        }
        var cmdID = app.findMenuCommandId("Scene Edit Detection...");
        if (cmdID === 0) cmdID = app.findMenuCommandId(" Scene Edit Detection...");
        if (cmdID !== 0) {
            app.executeCommand(cmdID);
            return ok("Scene Edit Detection opened.");
        }
        throw new Error("Could not find Scene Edit Detection.");
    }

    function organizeFiles() {
        var proj = app.project;
        if (proj.numItems === 0) throw new Error("No items in project.");
        var typeMap = {};
        app.beginUndoGroup("Organize Project Files");
        try {
            for (var i = 1; i <= proj.numItems; i++) {
                var item = proj.item(i);
                if (item instanceof FolderItem) continue;
                var fileType = "OTHER";
                var itemName = item.name.toUpperCase();
                var ext = "";
                if (itemName.indexOf(".") !== -1) ext = itemName.split(".").pop();
                if (ext === "MP4" || ext === "MOV" || ext === "AVI" || ext === "MKV" || ext === "MP4V" || ext === "WEBM" || ext === "FLV" || ext === "WMV") {
                    fileType = "VIDEO";
                } else if (ext === "PNG" || ext === "PSD" || ext === ("A" + "I") || ext === "EXR" || ext === "JPG" || ext === "JPEG" || ext === "TIFF" || ext === "BMP" || ext === "GIF") {
                    fileType = "IMAGES";
                } else if (ext === "WAV" || ext === "MP3" || ext === "AAC" || ext === "AIFF" || ext === "M4A" || ext === "OGG" || ext === "FLAC") {
                    fileType = "AUDIO";
                } else if (ext === "SRT" || ext === "VTT" || ext === "ASS") {
                    fileType = "SUBTITLES";
                } else if (ext === "JSON" || ext === "XML" || ext === "TXT" || ext === "CSV") {
                    fileType = "DATA";
                } else if (item instanceof CompItem) {
                    fileType = "COMPOSITIONS";
                } else if (ext) {
                    fileType = ext;
                }
                if (!typeMap[fileType]) typeMap[fileType] = [];
                typeMap[fileType].push(item);
            }
            for (var type in typeMap) {
                var folderName = type + " FOLDER";
                var folder = null;
                for (var j = 1; j <= proj.numItems; j++) {
                    var checkItem = proj.item(j);
                    if (checkItem instanceof FolderItem && checkItem.name === folderName) {
                        folder = checkItem;
                        break;
                    }
                }
                if (!folder) folder = proj.items.addFolder(folderName);
                for (var k = 0; k < typeMap[type].length; k++) {
                    typeMap[type][k].parentFolder = folder;
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Project files organized.");
    }

    function safeFrameFilePart(value) {
        value = String(value || "current_frame").replace(/[\\\/:*?"<>|]/g, "_").replace(/^\s+|\s+$/g, "");
        return value || "current_frame";
    }

    function currentFrameNumber(comp) {
        var frame = 0;
        try {
            frame = Math.round((comp.time - comp.displayStartTime) * comp.frameRate);
        } catch (frameError) {
            frame = Math.round(comp.time * comp.frameRate);
        }
        return Math.max(0, frame);
    }

    function defaultFrameRenderFolder() {
        try {
            var home = Folder.desktop && Folder.desktop.parent ? Folder.desktop.parent : null;
            if (home) {
                var downloads = new Folder(home.fsName + "/Downloads");
                if (downloads.exists || downloads.create()) return downloads;
            }
        } catch (downloadsError) {}
        return Folder.desktop || Folder.myDocuments;
    }

    function uniquePngFile(folder, baseName) {
        var file = new File(folder.fsName + "/" + baseName + ".png");
        var index = 2;
        while (file.exists) {
            file = new File(folder.fsName + "/" + baseName + "_" + index + ".png");
            index++;
        }
        return file;
    }

    function currentFrameOutputFile(comp, payload) {
        var outputFile = null;
        if (payload && payload.path) {
            outputFile = new File(String(payload.path));
        } else {
            var defaultName = safeFrameFilePart(comp.name) + "_frame_" + currentFrameNumber(comp) + ".png";
            var defaultFile = new File(defaultFrameRenderFolder().fsName + "/" + defaultName);
            try {
                outputFile = defaultFile.saveDlg("Save current frame as PNG", "PNG:*.png");
            } catch (saveDlgError) {
                outputFile = File.saveDialog("Save current frame as PNG", "PNG:*.png");
            }
        }
        if (!outputFile) return null;
        if (!/\.png$/i.test(outputFile.fsName)) outputFile = new File(outputFile.fsName + ".png");
        return outputFile;
    }

    function findPngOutputTemplate(om) {
        var templates = om.templates;
        var fallback = null;
        for (var i = 0; i < templates.length; i++) {
            var name = String(templates[i]).toLowerCase();
            if (name.indexOf("png") !== -1 && name.indexOf("sequence") !== -1) return templates[i];
            if (!fallback && name.indexOf("png") !== -1) fallback = templates[i];
        }
        return fallback;
    }

    function copyRenderedPngFromFolder(folder, outputFile) {
        var files = folder.getFiles(function (item) {
            return item instanceof File && /\.png(\d+)?$/i.test(item.name);
        });
        if (!files || !files.length) throw new Error("After Effects did not create a PNG frame.");
        var newest = files[0];
        var newestTime = newest.modified ? newest.modified.getTime() : 0;
        for (var i = 1; i < files.length; i++) {
            var time = files[i].modified ? files[i].modified.getTime() : 0;
            if (time >= newestTime) {
                newest = files[i];
                newestTime = time;
            }
        }
        if (outputFile.exists) outputFile.remove();
        if (!newest.copy(outputFile.fsName)) throw new Error("Could not copy rendered frame to:\n" + outputFile.fsName);
    }

    function removeFolderFiles(folder) {
        try {
            var files = folder.getFiles();
            for (var i = 0; i < files.length; i++) {
                try { files[i].remove(); } catch (removeFileError) {}
            }
            folder.remove();
        } catch (removeFolderError) {}
    }

    function renderFrameViaQueue(comp, outputFile) {
        var tempFolder = new Folder(Folder.temp.fsName + "/WFV3Frame_" + (new Date()).getTime() + "_" + Math.floor(Math.random() * 100000));
        if (!tempFolder.create()) throw new Error("Could not create a temp render folder.");
        var queue = app.project.renderQueue;
        var queueItem = null;
        var previousRenderStates = [];
        try {
            queueItem = queue.items.add(comp);
            var om = queueItem.outputModule(1);
            var templateName = findPngOutputTemplate(om);
            if (!templateName) throw new Error("After Effects PNG output is not available.");
            om.applyTemplate(templateName);
            om.file = new File(tempFolder.fsName + "/frame.png");
            queueItem.timeSpanStart = comp.time;
            queueItem.timeSpanDuration = 1 / comp.frameRate;
            for (var i = 1; i <= queue.numItems; i++) {
                var item = queue.item(i);
                previousRenderStates.push({ item: item, render: item.render });
                if (item !== queueItem) item.render = false;
            }
            queueItem.render = true;
            app.beginSuppressDialogs();
            try {
                queue.render();
            } finally {
                app.endSuppressDialogs(false);
            }
            copyRenderedPngFromFolder(tempFolder, outputFile);
        } finally {
            for (var r = 0; r < previousRenderStates.length; r++) {
                try { previousRenderStates[r].item.render = previousRenderStates[r].render; } catch (restoreError) {}
            }
            try { if (queueItem) queueItem.remove(); } catch (removeQueueError) {}
            removeFolderFiles(tempFolder);
        }
    }

    function renderCurrentFrame(payload) {
        payload = payload || {};
        var comp = activeComp("Open a composition to render the current frame.");
        var outputFile = currentFrameOutputFile(comp, payload);
        if (!outputFile) return ok("Render current frame cancelled.");
        var outputPath = outputFile.fsName;
        if (outputFile.exists && payload.overwrite !== true) {
            return fail("The output file already exists: " + outputFile.name, { action: "confirmOverwrite", path: outputPath, name: outputFile.name });
        }
        app.beginUndoGroup("Render Current Frame");
        try {
            var rendered = false;
            var directPngError = null;
            var queueCountBefore = app.project.renderQueue.numItems;
            try {
                app.beginSuppressDialogs();
                try {
                    comp.saveFrameToPng(comp.time, outputFile);
                } finally {
                    app.endSuppressDialogs(false);
                }
                rendered = true;
                for (var wait = 0; wait < 20 && !outputFile.exists; wait++) {
                    $.sleep(100);
                }
            } catch (saveFrameError) {
                directPngError = saveFrameError;
                rendered = outputFile.exists;
            }
            try {
                while (app.project.renderQueue.numItems > queueCountBefore) app.project.renderQueue.item(app.project.renderQueue.numItems).remove();
            } catch (removeDirectQueueError) {}
            if (!rendered) {
                try {
                    renderFrameViaQueue(comp, outputFile);
                } catch (queueError) {
                    throw new Error("Could not save the PNG frame.\n" + (directPngError && directPngError.message ? directPngError.message : directPngError || "") + "\n" + (queueError && queueError.message ? queueError.message : queueError));
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Current frame rendered: " + outputFile.name, { path: outputPath, name: outputFile.name });
    }

    function alignToMarkers() {
        var comp = activeComp();
        requireSelected(comp, "Select layers top to bottom.");
        var selectedLayers = selectedLayersCopy(comp);
        selectedLayers.reverse();
        var markers = comp.markerProperty;
        if (markers.numKeys === 0) throw new Error("Add markers to the comp first.");
        app.beginUndoGroup("Align Layers Top-Down");
        try {
            for (var i = 0; i < selectedLayers.length; i++) {
                if (i + 1 <= markers.numKeys) {
                    var markerTime = markers.keyTime(i + 1);
                    var layer = selectedLayers[i];
                    var offset = layer.inPoint - layer.startTime;
                    layer.startTime = markerTime - offset;
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Layers aligned to markers.");
    }

    function copyEffects() {
        var comp = activeComp();
        requireSelected(comp);
        var sourceLayer = comp.selectedLayers[0];
        NS._copiedEffects = captureEffectsFromLayer(sourceLayer);
        if (NS._copiedEffects.length === 0) throw new Error("No effects found on source layer: " + sourceLayer.name);
        saveObjectFile(COPIED_EFFECTS_FILE, NS._copiedEffects);
        return ok("Copied " + NS._copiedEffects.length + " effect(s).");
    }

    function copySelectedEffects() {
        var comp = activeComp();
        var selectedEffects = captureSelectedEffects(comp);
        if (selectedEffects.length === 0 && comp.selectedLayers && comp.selectedLayers.length > 0) {
            selectedEffects = captureEffectsFromLayer(comp.selectedLayers[0]);
        }
        if (selectedEffects.length === 0) throw new Error("Select effect(s) in Effect Controls or the timeline first.");
        NS._copiedSelectedEffects = selectedEffects;
        saveObjectFile(COPIED_SELECTED_EFFECTS_FILE, NS._copiedSelectedEffects);
        return ok("Copied " + selectedEffects.length + " selected effect(s).");
    }

    function removeEffects() {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        var removed = 0;
        app.beginUndoGroup("Remove All Effects");
        try {
            for (var i = 0; i < selected.length; i++) {
                var effects = selected[i].property("ADBE Effect Parade");
                if (effects) {
                    for (var j = effects.numProperties; j >= 1; j--) {
                        effects.property(j).remove();
                        removed++;
                    }
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Removed " + removed + " effect(s).");
    }

    function pasteEffects() {
        var comp = activeComp();
        requireSelected(comp);
        if (!NS._copiedEffects || NS._copiedEffects.length === 0) {
            NS._copiedEffects = loadObjectFile(COPIED_EFFECTS_FILE, []);
        }
        if (!NS._copiedEffects || NS._copiedEffects.length === 0) throw new Error("Press Copy All Effects first.");
        var targetLayers = selectedLayersCopy(comp);
        var applied = 0;
        app.beginUndoGroup("Paste All Effects");
        try {
            for (var i = 0; i < targetLayers.length; i++) {
                applied += applyEffectsToLayer(targetLayers[i], NS._copiedEffects);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Pasted " + applied + " effect(s).");
    }

    function pasteSelectedEffects() {
        var comp = activeComp();
        requireSelected(comp);
        if (!NS._copiedSelectedEffects || NS._copiedSelectedEffects.length === 0) {
            NS._copiedSelectedEffects = loadObjectFile(COPIED_SELECTED_EFFECTS_FILE, []);
        }
        if (!NS._copiedSelectedEffects || NS._copiedSelectedEffects.length === 0) throw new Error("Press Copy Selected Effects first.");
        var targetLayers = selectedLayersCopy(comp);
        var applied = 0;
        app.beginUndoGroup("Paste Selected Effects");
        try {
            for (var i = 0; i < targetLayers.length; i++) {
                applied += applyEffectsToLayer(targetLayers[i], NS._copiedSelectedEffects);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Pasted " + applied + " selected effect(s).");
    }

    function getLayerCompBounds(layer, time) {
        var rect = getLayerSourceRect(layer, time);
        if (!rect || rect.width === 0 || rect.height === 0) return null;
        var pts = [
            [rect.left, rect.top],
            [rect.left + rect.width, rect.top],
            [rect.left + rect.width, rect.top + rect.height],
            [rect.left, rect.top + rect.height]
        ];
        var minX = null;
        var minY = null;
        var maxX = null;
        var maxY = null;
        for (var i = 0; i < pts.length; i++) {
            var p = null;
            try {
                p = layer.toComp(pts[i]);
            } catch (e) {
                p = null;
            }
            if (!p) return null;
            if (minX === null || p[0] < minX) minX = p[0];
            if (maxX === null || p[0] > maxX) maxX = p[0];
            if (minY === null || p[1] < minY) minY = p[1];
            if (maxY === null || p[1] > maxY) maxY = p[1];
        }
        return { left: minX, top: minY, right: maxX, bottom: maxY, width: maxX - minX, height: maxY - minY };
    }

    function unionBounds(boundsList) {
        var out = null;
        for (var i = 0; i < boundsList.length; i++) {
            var b = boundsList[i];
            if (!b) continue;
            if (!out) {
                out = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
            } else {
                if (b.left < out.left) out.left = b.left;
                if (b.top < out.top) out.top = b.top;
                if (b.right > out.right) out.right = b.right;
                if (b.bottom > out.bottom) out.bottom = b.bottom;
            }
        }
        if (!out) return null;
        out.width = out.right - out.left;
        out.height = out.bottom - out.top;
        return out;
    }

    function alignLayers(direction) {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        app.beginUndoGroup("Align Layers");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                var rect = getLayerSourceRect(layer, comp.time);
                if (!rect || rect.width === 0 || rect.height === 0) continue;
                setPropertyValue(layer.anchorPoint, [rect.left + rect.width / 2, rect.top + rect.height / 2], comp);
                var layerWidth = rect.width * (layer.scale.value[0] / 100);
                var layerHeight = rect.height * (layer.scale.value[1] / 100);
                var pos = layer.position.value;
                var x = pos[0];
                var y = pos[1];
                switch (direction) {
                    case "top": y = layerHeight / 2; break;
                    case "bottom": y = comp.height - layerHeight / 2; break;
                    case "left": x = layerWidth / 2; break;
                    case "right": x = comp.width - layerWidth / 2; break;
                    case "topLeft": x = layerWidth / 2; y = layerHeight / 2; break;
                    case "topRight": x = comp.width - layerWidth / 2; y = layerHeight / 2; break;
                    case "bottomLeft": x = layerWidth / 2; y = comp.height - layerHeight / 2; break;
                    case "bottomRight": x = comp.width - layerWidth / 2; y = comp.height - layerHeight / 2; break;
                    case "center": x = comp.width / 2; y = comp.height / 2; break;
                }
                var nextPos = [x, y];
                if (pos.length > 2) nextPos.push(pos[2]);
                setPropertyValue(layer.position, nextPos, comp);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Aligned layer(s).");
    }

    function fitLayers(mode) {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        app.beginUndoGroup("Fit Layers");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                var rect = getLayerSourceRect(layer, comp.time);
                if (!rect || rect.width === 0 || rect.height === 0) continue;
                var scaleX = (comp.width / rect.width) * 100;
                var scaleY = (comp.height / rect.height) * 100;
                if (mode === "width") scaleY = scaleX;
                if (mode === "height") scaleX = scaleY;
                setPropertyValue(layer.scale, [scaleX, scaleY], comp);
                setPropertyValue(layer.anchorPoint, [rect.left + rect.width / 2, rect.top + rect.height / 2], comp);
                setPropertyValue(layer.position, [comp.width / 2, comp.height / 2], comp);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Layer(s) fitted.");
    }

    function quickSplit() {
        var comp = activeComp("Open a composition first.");
        var splitCmd = app.findMenuCommandId("Split Layer");
        if (!splitCmd) throw new Error("Could not find Split Layer command.");
        var selected = selectedLayersCopy(comp);
        app.beginUndoGroup("AE Style Split");
        try {
            if (selected.length > 0) {
                for (var i = 0; i < selected.length; i++) {
                    for (var j = 1; j <= comp.numLayers; j++) comp.layer(j).selected = false;
                    selected[i].selected = true;
                    app.executeCommand(splitCmd);
                }
            } else {
                for (var k = 1; k <= comp.numLayers; k++) {
                    var layer = comp.layer(k);
                    if (comp.time >= layer.inPoint && comp.time <= layer.outPoint) {
                        for (var m = 1; m <= comp.numLayers; m++) comp.layer(m).selected = false;
                        layer.selected = true;
                        app.executeCommand(splitCmd);
                    }
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Split command completed.");
    }

    function moveLayerEdge(edge) {
        var comp = activeComp("Open a composition.");
        requireSelected(comp);
        var t = comp.time;
        var layerIndices = [];
        for (var x = 0; x < comp.selectedLayers.length; x++) layerIndices.push(comp.selectedLayers[x].index);
        app.beginUndoGroup(edge === "start" ? "Move Layer Start" : "Move Layer End");
        try {
            for (var i = 0; i < layerIndices.length; i++) {
                var layer = comp.layer(layerIndices[i]);
                layer.startTime += edge === "start" ? (t - layer.inPoint) : (t - layer.outPoint);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Layer edge aligned.");
    }

    function importMedia() {
        if (!app.project) app.newProject();
        var activeItem = app.project.activeItem;
        var targetComp = activeItem instanceof CompItem ? activeItem : null;
        var importFile = File.openDialog(
            "Select a video or image to import",
            "*.*",
            false
        );
        if (importFile === null) return ok("Import cancelled.");
        var ext = importFile.name.toLowerCase().split(".").pop();
        var allowedExts = ["mov", "mp4", "avi", "mkv", "flv", "wmv", "mpg", "mpeg", "m4v", "mts", "webm", "jpg", "jpeg", "png", "tif", "tiff", "bmp", "gif", "psd"];
        if (arrayIndexOf(allowedExts, ext) === -1) throw new Error("Only video or image formats are allowed.");
        var importOptions = new ImportOptions(importFile);
        if (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "tif" || ext === "tiff" || ext === "bmp" || ext === "gif") {
            importOptions.sequence = false;
        }
        var canImportFootage = true;
        try {
            canImportFootage = importOptions.canImportAs(ImportAsType.FOOTAGE);
        } catch (canImportErr) {
            canImportFootage = true;
        }
        if (!canImportFootage) throw new Error("After Effects cannot import this file as footage.");
        importOptions.importAs = ImportAsType.FOOTAGE;
        app.beginUndoGroup("Import Media");
        try {
            var importedItem = app.project.importFile(importOptions);
            if (!importedItem) throw new Error("Import failed.");
            addRecentVisual(importedItem.name);
            if (targetComp) targetComp.layers.add(importedItem);
        } finally {
            app.endUndoGroup();
        }
        return ok(targetComp ? "Imported " + importFile.name + "." : "Imported " + importFile.name + " to project.");
    }

    function pushUniqueProjectItem(items, item) {
        if (!item) return false;
        for (var i = 0; i < items.length; i++) {
            if (items[i] === item) return false;
        }
        items.push(item);
        return true;
    }

    function collectProjectFolderChildren(folderItem, items) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item.parentFolder === folderItem) {
                collectProjectItemForTransfer(item, items);
            }
        }
    }

    function collectCompLayerSources(compItem, items) {
        for (var i = 1; i <= compItem.numLayers; i++) {
            try {
                var src = compItem.layer(i).source;
                if (src) collectProjectItemForTransfer(src, items);
            } catch (ignoreSource) {}
        }
    }

    function projectItemId(item) {
        try {
            if (item && typeof item.id !== "undefined") return item.id;
        } catch (ignoreId) {}
        return null;
    }

    function markProjectItem(map, item) {
        var id = projectItemId(item);
        if (id === null) return;
        map["i" + id] = true;
    }

    function projectItemMarked(map, item) {
        var id = projectItemId(item);
        return id !== null && map["i" + id] === true;
    }

    function collectUsedLayerSourceIds() {
        var used = {};
        if (!app.project) return used;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (!(item instanceof CompItem)) continue;
            for (var l = 1; l <= item.numLayers; l++) {
                try {
                    var src = item.layer(l).source;
                    if (src) markProjectItem(used, src);
                } catch (ignoreSource) {}
            }
        }
        return used;
    }

    function markProtectedComp(map, item) {
        if (item instanceof CompItem) markProjectItem(map, item);
    }

    function protectedCompIds() {
        var protectedItems = {};
        if (!app.project) return protectedItems;
        markProtectedComp(protectedItems, app.project.activeItem);
        try {
            var selected = app.project.selection || [];
            for (var i = 0; i < selected.length; i++) markProtectedComp(protectedItems, selected[i]);
        } catch (ignoreSelection) {}
        try {
            var rq = app.project.renderQueue;
            for (var r = 1; r <= rq.numItems; r++) markProtectedComp(protectedItems, rq.item(r).comp);
        } catch (ignoreQueue) {}
        return protectedItems;
    }

    function deleteUnusedComps() {
        if (!app.project) throw new Error("Open a project first.");
        var protectedItems = protectedCompIds();
        var removed = 0;
        app.beginUndoGroup("Delete Unused Comps");
        try {
            var changed = true;
            while (changed) {
                changed = false;
                var used = collectUsedLayerSourceIds();
                for (var i = app.project.numItems; i >= 1; i--) {
                    var item = app.project.item(i);
                    if (item instanceof CompItem && !projectItemMarked(used, item) && !projectItemMarked(protectedItems, item)) {
                        item.remove();
                        removed++;
                        changed = true;
                    }
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Deleted " + removed + " unused comp(s).");
    }

    function deleteUnusedMedia() {
        if (!app.project) throw new Error("Open a project first.");
        var used = collectUsedLayerSourceIds();
        var removed = 0;
        app.beginUndoGroup("Delete Unused Media");
        try {
            for (var i = app.project.numItems; i >= 1; i--) {
                var item = app.project.item(i);
                if (item instanceof FootageItem && !projectItemMarked(used, item)) {
                    item.remove();
                    removed++;
                }
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Deleted " + removed + " unused media item(s).");
    }

    function collectProjectItemForTransfer(item, items) {
        if (!item) return;
        if (!pushUniqueProjectItem(items, item)) return;
        if (item instanceof FolderItem) {
            collectProjectFolderChildren(item, items);
        } else if (item instanceof CompItem) {
            collectCompLayerSources(item, items);
        }
    }

    function selectedProjectItemsForTransfer() {
        var selected = app.project.selection || [];
        if (!selected.length) throw new Error("Select folder(s) or pre-comp(s) in the Project panel first.");
        var items = [];
        for (var i = 0; i < selected.length; i++) {
            collectProjectItemForTransfer(selected[i], items);
        }
        return items;
    }

    function selectionContainsFolder() {
        var selected = app.project.selection || [];
        for (var i = 0; i < selected.length; i++) {
            if (selected[i] instanceof FolderItem) return true;
        }
        return false;
    }

    function flattenProjectItemsToRoot() {
        var rootFolder = app.project.rootFolder;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (!(item instanceof FolderItem)) {
                try {
                    item.parentFolder = rootFolder;
                } catch (ignoreMove) {}
            }
        }
    }

    function folderHasProjectChildren(folderItem) {
        for (var i = 1; i <= app.project.numItems; i++) {
            if (app.project.item(i).parentFolder === folderItem) return true;
        }
        return false;
    }

    function removeEmptyProjectFolders() {
        var removed = true;
        while (removed) {
            removed = false;
            for (var i = app.project.numItems; i >= 1; i--) {
                var item = app.project.item(i);
                if (item instanceof FolderItem && !folderHasProjectChildren(item)) {
                    try {
                        item.remove();
                        removed = true;
                    } catch (ignoreRemove) {}
                }
            }
        }
    }

    function copyProjectItems() {
        if (!app.project.file) throw new Error("Save the current project before copying selected project items.");
        var originalFile = app.project.file;
        var items = selectedProjectItemsForTransfer();
        var keepSelectedFolders = selectionContainsFolder();
        var transferFile = storageFile(PROJECT_TRANSFER_FILE);
        var caught = null;
        try {
            app.project.save(originalFile);
            app.beginSuppressDialogs();
            try {
                app.project.reduceProject(items);
                if (!keepSelectedFolders) flattenProjectItemsToRoot();
                removeEmptyProjectFolders();
                app.project.save(transferFile);
            } finally {
                app.endSuppressDialogs(false);
            }
        } catch (e) {
            caught = e;
        }
        try {
            app.open(originalFile);
        } catch (openErr) {
            if (!caught) caught = openErr;
        }
        if (caught) throw caught;
        return ok("Copied selected project item(s) into transfer AEP.");
    }

    function pasteProjectItems() {
        var transferFile = storageFile(PROJECT_TRANSFER_FILE);
        if (!transferFile.exists) throw new Error("No copied project items found. Use Copy Project Items first.");
        var importOptions = new ImportOptions(transferFile);
        try {
            if (importOptions.canImportAs(ImportAsType.PROJECT)) importOptions.importAs = ImportAsType.PROJECT;
        } catch (e) {}
        app.beginUndoGroup("Paste Project Items");
        try {
            app.project.importFile(importOptions);
        } finally {
            app.endUndoGroup();
        }
        return ok("Pasted copied project item(s).");
    }

    function getCompSettings() {
        var comp = activeComp("Please open a composition first.");
        var pixelIndex = 0;
        if (Math.abs(comp.pixelAspect - 0.9) < 0.01) pixelIndex = 1;
        else if (Math.abs(comp.pixelAspect - 1.09) < 0.01) pixelIndex = 2;
        return ok("", {
            name: comp.name,
            frameRate: comp.frameRate,
            width: comp.width,
            height: comp.height,
            pixelAspect: comp.pixelAspect,
            pixelIndex: pixelIndex,
            previewIndex: comp.displayStartFrame || 0,
            duration: comp.duration,
            durationTc: secondsToTimecode(comp.duration, comp.frameRate)
        });
    }

    function applyCompSettings(payload) {
        var comp = activeComp("Please open a composition first.");
        app.beginUndoGroup("Modify Composition Settings");
        try {
            if (payload.name && String(payload.name).length > 0) comp.name = String(payload.name);
            var newFps = parseFloat(payload.frameRate);
            if (newFps > 0) comp.frameRate = newFps;
            var w = parseInt(payload.width, 10);
            var h = parseInt(payload.height, 10);
            if (w > 0) comp.width = w;
            if (h > 0) comp.height = h;
            var newDuration = timecodeToSeconds(payload.durationTc, comp.frameRate);
            if (newDuration > 0) comp.duration = newDuration;
            switch (parseInt(payload.pixelIndex, 10) || 0) {
                case 1: comp.pixelAspect = 0.9; break;
                case 2: comp.pixelAspect = 1.09; break;
                case 3: comp.pixelAspect = 1; break;
                default: comp.pixelAspect = 1; break;
            }
            try { comp.displayStartFrame = parseInt(payload.previewIndex, 10) || 0; } catch (ignorePreview) {}
            app.activate();
        } finally {
            app.endUndoGroup();
        }
        return ok("Composition settings applied.");
    }

    function favoriteItems(kind) {
        var pathsFile = kind === "ffx" ? "ae_fav_ffx.txt" : "ae_fav_visuals.txt";
        var namesFile = kind === "ffx" ? "ae_fav_ffx_names.txt" : "ae_fav_visuals_names.txt";
        var files = loadData(pathsFile);
        var names = loadDisplayNames(namesFile, files.length, files);
        var items = [];
        for (var i = 0; i < files.length; i++) {
            items.push({ index: i, name: decodeURI(names[i] || files[i].name), path: files[i].fsName, exists: files[i].exists });
        }
        return { pathsFile: pathsFile, namesFile: namesFile, files: files, names: names, items: items };
    }

    function favoriteFileByIndex(info, index) {
        if (!info || index < 0 || index >= info.files.length) return null;
        var path = "";
        try {
            if (info.items && info.items[index] && info.items[index].path) path = info.items[index].path;
        } catch (ignoreItemPath) {}
        if (!path) {
            try { path = info.files[index].fsName; } catch (ignoreFilePath) {}
        }
        return path ? new File(path) : info.files[index];
    }

    function resolveFavoriteFfxFile(info, index, pathText) {
        var file = null;
        if (pathText) file = new File(String(pathText));
        if ((!file || !file.exists) && !isNaN(index)) file = favoriteFileByIndex(info, index);
        if ((!file || !file.exists) && !isNaN(index) && info && info.items && info.items[index] && info.items[index].path) {
            file = new File(String(info.items[index].path));
        }
        return file;
    }

    function getFavoriteEffects() {
        var info = favoriteItems("ffx");
        return ok("", { items: info.items, recent: loadStringArray(RECENT_FFX_FILE) });
    }

    function addFavoriteEffects() {
        var info = favoriteItems("ffx");
        var ffxFiles = File.openDialog("Select FFX files", "FFX files:*.ffx", true);
        if (!ffxFiles) return getFavoriteEffects();
        var filesToAdd = isArray(ffxFiles) ? ffxFiles : [ffxFiles];
        for (var i = 0; i < filesToAdd.length; i++) {
            info.files.push(filesToAdd[i]);
            info.names.push(filesToAdd[i].name);
        }
        saveData(info.pathsFile, info.files);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteEffects();
    }

    function renameFavoriteEffect(payload) {
        var info = favoriteItems("ffx");
        var idx = parseInt(payload.index, 10);
        if (idx < 0 || idx >= info.names.length) throw new Error("Select one item to rename.");
        info.names[idx] = String(payload.name || info.names[idx]);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteEffects();
    }

    function removeFavoriteEffects(payload) {
        var info = favoriteItems("ffx");
        var indices = payload.indices || [];
        indices.sort(function (a, b) { return b - a; });
        for (var i = 0; i < indices.length; i++) {
            var idx = parseInt(indices[i], 10);
            if (idx >= 0 && idx < info.files.length) {
                info.files.splice(idx, 1);
                info.names.splice(idx, 1);
            }
        }
        saveData(info.pathsFile, info.files);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteEffects();
    }

    function applyFavoriteEffects(payload) {
        var indices = payload.indices || [];
        var paths = payload.paths || [];
        if (!indices.length && !paths.length) throw new Error("Select FFX files to apply first.");
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select one or more layers to apply the FFX.");
        var info = favoriteItems("ffx");
        var selected = selectedLayersCopy(comp);
        var successCount = 0;
        var missing = [];
        var lastApplyError = "";
        app.beginUndoGroup("Apply FFX Presets");
        try {
            var maxItems = Math.max(indices.length, paths.length);
            for (var i = 0; i < maxItems; i++) {
                var idx = parseInt(indices[i], 10);
                var ffxFile = resolveFavoriteFfxFile(info, idx, paths[i]);
                if (!ffxFile || !ffxFile.exists) {
                    missing.push(String(paths[i] || (idx >= 0 && idx < info.items.length ? info.items[idx].path : "missing FFX")));
                    continue;
                }
                for (var j = 0; j < selected.length; j++) {
                    try {
                        var originalTime = comp.time;
                        try {
                            selectOnlyLayer(comp, selected[j]);
                            comp.time = selected[j].inPoint;
                            selected[j].applyPreset(ffxFile);
                        } finally {
                            comp.time = originalTime;
                        }
                        successCount++;
                        addRecentEffect(decodeURI((idx >= 0 && idx < info.names.length ? info.names[idx] : "") || ffxFile.name));
                    } catch (layerError) {
                        lastApplyError = layerError && layerError.message ? layerError.message : String(layerError);
                    }
                }
            }
            restoreSelectedLayers(comp, selected);
        } finally {
            try { restoreSelectedLayers(comp, selected); } catch (ignoreRestoreFavoriteFfxSelection) {}
            app.endUndoGroup();
        }
        if (successCount === 0) {
            if (missing.length) throw new Error("Selected FFX file was not found:\n" + missing[0] + "\nRemove it and add the FFX again.");
            throw new Error("No selected FFX could be applied." + (lastApplyError ? "\nAfter Effects error: " + lastApplyError : "\nSelect an unlocked layer and check that this FFX supports the selected layer type."));
        }
        return ok("Applied " + successCount + " preset(s).");
    }

    function lockKeyframesToPoint(mode) {
        var comp = activeComp("Open a comp and select the layer first.");
        requireSelected(comp, "Select the adjustment layer(s) you want.");
        var layers = selectedLayersCopy(comp);
        var processedProps = 0;
        var toOut = (mode === "out");
        app.beginUndoGroup(toOut ? "Snap Keyframes to Out Point - Preserve Curves" : "Snap Keyframes to In Point - Preserve Curves");
        try {
            for (var i = 0; i < layers.length; i++) {
                var layer = layers[i];
                function processProps(group) {
                    for (var p = 1; p <= group.numProperties; p++) {
                        var prop = group.property(p);
                        if (prop.propertyType === PropertyType.PROPERTY && prop.canVaryOverTime && prop.numKeys > 0) {
                            try {
                                if (snapThisPropToPoint(prop, layer, toOut)) processedProps++;
                            } catch (snapErr) {
                                // Some effect parameters cannot be rebuilt safely; skip them.
                            }
                        } else if (prop.propertyType === PropertyType.INDEXED_GROUP || prop.propertyType === PropertyType.NAMED_GROUP) {
                            processProps(prop);
                        }
                    }
                }
                processProps(layer);
            }
        } finally {
            app.endUndoGroup();
        }
        if (processedProps === 0) throw new Error("No keyframes found to lock.");
        return ok("Locked keyframes to " + (toOut ? "out point" : "in point") + " on " + processedProps + " property group(s).");
    }

    function lockKeyframesToInPoint() {
        return lockKeyframesToPoint("in");
    }

    function lockKeyframesToOutPoint() {
        return lockKeyframesToPoint("out");
    }

    function snapThisPropToPoint(prop, layer, toOut) {
        if (prop.numKeys < 1) return false;
        var anchorKey = toOut ? prop.numKeys : 1;
        var anchorTime = prop.keyTime(anchorKey);
        var targetTime = toOut ? layer.outPoint : layer.inPoint;
        var shift = targetTime - anchorTime;
        if (Math.abs(shift) < 0.001) return false;
        var keyData = [];
        for (var k = 1; k <= prop.numKeys; k++) {
            var info = {
                time: prop.keyTime(k),
                value: prop.keyValue(k),
                easeIn: null,
                easeOut: null,
                interpIn: null,
                interpOut: null,
                spatialInTangents: null,
                spatialOutTangents: null,
                spatialContinuous: null,
                spatialAutoBezier: null
            };
            try {
                info.easeIn = prop.keyInTemporalEase(k);
                info.easeOut = prop.keyOutTemporalEase(k);
                info.interpIn = prop.keyInInterpolationType(k);
                info.interpOut = prop.keyOutInterpolationType(k);
            } catch (easeErr) {}
            try {
                if (prop.isSpatial && prop.propertyValueType !== PropertyValueType.NO_VALUE) {
                    info.spatialInTangents = prop.keyInSpatialTangents(k);
                    info.spatialOutTangents = prop.keyOutSpatialTangents(k);
                    info.spatialContinuous = prop.keySpatialContinuous(k);
                    info.spatialAutoBezier = prop.keySpatialAutoBezier(k);
                }
            } catch (spatialErr) {}
            keyData.push(info);
        }
        for (var old = prop.numKeys; old >= 1; old--) prop.removeKey(old);
        for (var m = 0; m < keyData.length; m++) {
            var newTime = keyData[m].time + shift;
            var newKeyIndex = prop.addKey(newTime);
            prop.setValueAtKey(newKeyIndex, keyData[m].value);
            try {
                if (keyData[m].easeIn && keyData[m].easeOut) prop.setTemporalEaseAtKey(newKeyIndex, keyData[m].easeIn, keyData[m].easeOut);
                if (keyData[m].interpIn !== null && keyData[m].interpOut !== null) prop.setInterpolationTypeAtKey(newKeyIndex, keyData[m].interpIn, keyData[m].interpOut);
            } catch (restoreEaseErr) {}
            if (keyData[m].spatialInTangents) {
                try {
                    prop.setSpatialTangentsAtKey(newKeyIndex, keyData[m].spatialInTangents, keyData[m].spatialOutTangents);
                    prop.setSpatialContinuousAtKey(newKeyIndex, keyData[m].spatialContinuous);
                    prop.setSpatialAutoBezierAtKey(newKeyIndex, keyData[m].spatialAutoBezier);
                } catch (restoreSpatialErr) {}
            }
        }
        return true;
    }

    function getFavoriteVisuals() {
        var info = favoriteItems("visual");
        return ok("", { items: info.items, recent: loadStringArray(RECENT_VISUAL_FILE) });
    }

    function addFavoriteVisuals() {
        var info = favoriteItems("visual");
        var videoFiles = File.openDialog("Select Visuals", "Visuals/MP3:*.mp4;*.mov;*.avi;*.png;*.jpg;*.jpeg;*.mp3", true);
        if (!videoFiles) return getFavoriteVisuals();
        var filesToAdd = isArray(videoFiles) ? videoFiles : [videoFiles];
        for (var i = 0; i < filesToAdd.length; i++) {
            info.files.push(filesToAdd[i]);
            info.names.push(filesToAdd[i].name);
        }
        saveData(info.pathsFile, info.files);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteVisuals();
    }

    function renameFavoriteVisual(payload) {
        var info = favoriteItems("visual");
        var idx = parseInt(payload.index, 10);
        if (idx < 0 || idx >= info.names.length) throw new Error("Select one item to rename.");
        info.names[idx] = String(payload.name || info.names[idx]);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteVisuals();
    }

    function removeFavoriteVisuals(payload) {
        var info = favoriteItems("visual");
        var indices = payload.indices || [];
        indices.sort(function (a, b) { return b - a; });
        for (var i = 0; i < indices.length; i++) {
            var idx = parseInt(indices[i], 10);
            if (idx >= 0 && idx < info.files.length) {
                info.files.splice(idx, 1);
                info.names.splice(idx, 1);
            }
        }
        saveData(info.pathsFile, info.files);
        saveDisplayNames(info.namesFile, info.names);
        return getFavoriteVisuals();
    }

    function importFavoriteVisuals(payload) {
        var indices = payload.indices || [];
        if (!indices.length) throw new Error("Select assets to import.");
        var comp = activeComp("Open a composition first.");
        var info = favoriteItems("visual");
        var importCount = 0;
        app.beginUndoGroup("Import Visual Assets");
        try {
            for (var i = 0; i < indices.length; i++) {
                var idx = parseInt(indices[i], 10);
                if (idx < 0 || idx >= info.files.length) continue;
                var assetFile = info.files[idx];
                if (!assetFile || !assetFile.exists) continue;
                try {
                    var importOptions = new ImportOptions(assetFile);
                    if (importOptions.canImportAs(ImportAsType.FOOTAGE)) importOptions.importAs = ImportAsType.FOOTAGE;
                    var importedItem = app.project.importFile(importOptions);
                    if (importedItem) {
                        comp.layers.add(importedItem);
                        importCount++;
                        addRecentVisual(decodeURI(info.names[idx] || assetFile.name));
                    }
                } catch (ignoreAsset) {}
            }
        } finally {
            app.endUndoGroup();
        }
        if (importCount === 0) throw new Error("No selected visuals could be imported. Check the saved files and open a composition.");
        return ok("Imported " + importCount + " asset(s).");
    }

    function findCompById(id) {
        if (!id || !app.project) return null;
        for (var i = 1; i <= app.project.numItems; i++) {
            var item = app.project.item(i);
            if (item instanceof CompItem && item.id === id) return item;
        }
        return null;
    }

    function autoSubtitleSourceFile(layer) {
        if (!layer.source || !layer.source.file) {
            throw new Error("Select a video or audio footage layer. For precomps, open the precomp and select the actual media layer.");
        }
        var file = layer.source.file;
        if (!file.exists) {
            throw new Error("Selected source file is missing:\n" + file.fsName);
        }
        return file;
    }

    function selectedMediaSourceData(comp, layer, file, message) {
        var sourceDuration = 0;
        var sourceFrameRate = 0;
        var sourceWidth = 0;
        var sourceHeight = 0;
        try { sourceDuration = Number(layer.source.duration) || 0; } catch (ignoreSourceDuration) {}
        try { sourceFrameRate = Number(layer.source.frameRate) || 0; } catch (ignoreSourceFps) {}
        try { sourceWidth = Number(layer.source.width) || 0; } catch (ignoreSourceWidth) {}
        try { sourceHeight = Number(layer.source.height) || 0; } catch (ignoreSourceHeight) {}

        var stretch = 100;
        try { stretch = Number(layer.stretch); } catch (ignoreStretch) {}
        if (isNaN(stretch) || stretch === 0) stretch = 100;
        var positiveStretch = stretch > 0;
        var timeScale = positiveStretch ? stretch / 100 : 1;
        var trimStart = 0;
        var trimDuration = 0;
        var visibleDuration = 0;
        var sourceRangeFromLayer = false;
        try { visibleDuration = Math.max(0, Number(layer.outPoint) - Number(layer.inPoint)); } catch (ignoreVisibleDuration) {}
        try {
            if (typeof layer.sourceTime === "function") {
                var sourceIn = Number(layer.sourceTime(layer.inPoint));
                var sourceOut = Number(layer.sourceTime(layer.outPoint));
                if (!isNaN(sourceIn) && !isNaN(sourceOut) && isFinite(sourceIn) && isFinite(sourceOut) && Math.abs(sourceOut - sourceIn) > 0) {
                    trimStart = Math.min(sourceIn, sourceOut);
                    trimDuration = Math.abs(sourceOut - sourceIn);
                    sourceRangeFromLayer = true;
                }
            }
        } catch (ignoreLayerSourceTime) {}
        if (!sourceRangeFromLayer && positiveStretch) {
            try { trimStart = (Number(layer.inPoint) - Number(layer.startTime)) / timeScale; } catch (ignoreTrimStart) { trimStart = 0; }
            try { trimDuration = visibleDuration / timeScale; } catch (ignoreTrimDuration) { trimDuration = visibleDuration; }
        } else if (!sourceRangeFromLayer) {
            trimStart = 0;
            trimDuration = sourceDuration || visibleDuration;
        }
        if (isNaN(trimStart) || trimStart < 0) trimStart = 0;
        if (isNaN(trimDuration) || trimDuration <= 0) trimDuration = sourceDuration || visibleDuration;
        if (sourceDuration > 0) {
            if (trimStart > sourceDuration) trimStart = Math.max(0, sourceDuration - trimDuration);
            if (trimStart + trimDuration > sourceDuration) trimDuration = Math.max(0, sourceDuration - trimStart);
        }
        if (isNaN(trimDuration) || trimDuration <= 0) trimDuration = sourceDuration || visibleDuration;
        var tolerance = sourceFrameRate > 0 ? (1 / sourceFrameRate) : 0.05;
        var canTrimSelectedRange = sourceRangeFromLayer || positiveStretch;
        var needsTrim = canTrimSelectedRange && trimDuration > 0 && (trimStart > tolerance || (sourceDuration > 0 && Math.abs(trimDuration - sourceDuration) > tolerance));

        return ok(message || "Selected media source ready.", {
            compId: comp.id || null,
            compName: comp.name,
            compDuration: comp.duration,
            layerIndex: layer.index,
            layerName: layer.name,
            layerStartTime: layer.startTime,
            layerInPoint: layer.inPoint,
            layerOutPoint: layer.outPoint,
            stretch: stretch,
            path: file.fsName,
            sourceDuration: sourceDuration,
            sourceFrameRate: sourceFrameRate,
            sourceWidth: sourceWidth,
            sourceHeight: sourceHeight,
            trimStart: trimStart,
            trimDuration: trimDuration,
            visibleDuration: visibleDuration,
            needsTrim: needsTrim,
            canTrimSelectedRange: canTrimSelectedRange
        });
    }

    function getAutoSubtitleSource() {
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select the footage layer that contains the speech audio.");
        var layer = comp.selectedLayers[0];
        var file = autoSubtitleSourceFile(layer);
        return selectedMediaSourceData(comp, layer, file, "Selected source ready.");
    }

    function autoSubtitleSourceData(comp, layer, file, message) {
        return selectedMediaSourceData(comp, layer, file, message || "Subtitle source ready.");
    }

    function importAutoSubtitleSource() {
        if (!app.project) app.newProject();
        var comp = activeComp("Open a composition first, then import the video or audio.");
        var importFile = File.openDialog(
            "Select video or audio to detect sound",
            "Video/Audio:*.mp4;*.mov;*.m4v;*.avi;*.webm;*.mp3;*.wav;*.m4a;*.aac",
            false
        );
        if (importFile === null) return ok("Import cancelled.", { cancelled: true });
        if (!importFile.exists) throw new Error("Selected file does not exist.");

        var ext = importFile.name.toLowerCase().split(".").pop();
        var allowedExts = ["mp4", "mov", "m4v", "avi", "webm", "mp3", "wav", "m4a", "aac"];
        if (arrayIndexOf(allowedExts, ext) === -1) throw new Error("Choose a video or audio file: MP4, MOV, MP3, WAV, M4A, AAC.");

        var importOptions = new ImportOptions(importFile);
        var canImportFootage = true;
        try {
            canImportFootage = importOptions.canImportAs(ImportAsType.FOOTAGE);
        } catch (canImportErr) {
            canImportFootage = true;
        }
        if (!canImportFootage) throw new Error("After Effects cannot import this file as footage.");
        importOptions.importAs = ImportAsType.FOOTAGE;

        var layer = null;
        app.beginUndoGroup("Import Auto Subtitle Source");
        try {
            var importedItem = app.project.importFile(importOptions);
            if (!importedItem) throw new Error("Import failed.");
            layer = comp.layers.add(importedItem);
            layer.name = importedItem.name;
            try { layer.startTime = comp.time; } catch (ignoreStart) {}
            try { layer.inPoint = comp.time; } catch (ignoreIn) {}
            try {
                var duration = Number(importedItem.duration);
                if (!isNaN(duration) && duration > 0) layer.outPoint = Math.min(comp.duration, comp.time + duration);
            } catch (ignoreOut) {}
            for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
            layer.selected = true;
        } finally {
            app.endUndoGroup();
        }

        return autoSubtitleSourceData(comp, layer, importFile, "Imported source ready.");
    }

    function importSongDetectionSource() {
        if (!app.project) app.newProject();
        var comp = activeComp("Open a composition first, then import the video or audio.");
        var importFile = File.openDialog(
            "Select video or audio to detect song",
            "Video/Audio:*.mp4;*.mov;*.m4v;*.avi;*.webm;*.mp3;*.wav;*.m4a;*.aac",
            false
        );
        if (importFile === null) return ok("Import cancelled.", { cancelled: true });
        if (!importFile.exists) throw new Error("Selected file does not exist.");

        var ext = importFile.name.toLowerCase().split(".").pop();
        var allowedExts = ["mp4", "mov", "m4v", "avi", "webm", "mp3", "wav", "m4a", "aac"];
        if (arrayIndexOf(allowedExts, ext) === -1) throw new Error("Choose a video or audio file: MP4, MOV, MP3, WAV, M4A, AAC.");

        var importOptions = new ImportOptions(importFile);
        var canImportFootage = true;
        try {
            canImportFootage = importOptions.canImportAs(ImportAsType.FOOTAGE);
        } catch (canImportErr) {
            canImportFootage = true;
        }
        if (!canImportFootage) throw new Error("After Effects cannot import this file as footage.");
        importOptions.importAs = ImportAsType.FOOTAGE;

        var layer = null;
        app.beginUndoGroup("Import Music Finder Source");
        try {
            var importedItem = app.project.importFile(importOptions);
            if (!importedItem) throw new Error("Import failed.");
            layer = comp.layers.add(importedItem);
            layer.name = "Music Finder Source";
            try { layer.startTime = comp.time; } catch (ignoreStart) {}
            try { layer.inPoint = comp.time; } catch (ignoreIn) {}
            try {
                var duration = Number(importedItem.duration);
                if (!isNaN(duration) && duration > 0) layer.outPoint = Math.min(comp.duration, comp.time + duration);
            } catch (ignoreOut) {}
            for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
            layer.selected = true;
        } finally {
            app.endUndoGroup();
        }

        return autoSubtitleSourceData(comp, layer, importFile, "Music Finder source ready.");
    }

    function vocalPad(value, length) {
        var text = String(value);
        while (text.length < length) text = "0" + text;
        return text;
    }

    function vocalStamp() {
        var d = new Date();
        return d.getFullYear() +
            vocalPad(d.getMonth() + 1, 2) +
            vocalPad(d.getDate(), 2) + "_" +
            vocalPad(d.getHours(), 2) +
            vocalPad(d.getMinutes(), 2) +
            vocalPad(d.getSeconds(), 2);
    }

    function vocalOutputRoot() {
        var base = new Folder(Folder.userData.fsName + "/WFV3VocalRemover");
        if (!base.exists && !base.create()) throw new Error("Could not create the vocal remover data folder.");
        var root = new Folder(base.fsName + "/outputs");
        if (!root.exists && !root.create()) throw new Error("Could not create the vocal remover output folder.");
        return root;
    }

    function vocalMakeJobFolder() {
        var folder = new Folder(vocalOutputRoot().fsName + "/Vocal_" + vocalStamp());
        if (!folder.create()) throw new Error("Could not create a vocal remover job folder.");
        return folder;
    }

    function getVocalRemoverSource() {
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select the video or audio layer to process.");
        var layer = comp.selectedLayers[0];
        var file = autoSubtitleSourceFile(layer);
        var folder = vocalMakeJobFolder();
        var result = selectedMediaSourceData(comp, layer, file, "Selected audio source ready.");
        result.data.jobFolder = folder.fsName;
        return result;
    }

    function getInterpolateSource() {
        var comp = activeComp("Open a composition first.");
        requireSelected(comp, "Select one video footage layer to interpolate.");
        var layer = comp.selectedLayers[0];
        var file = autoSubtitleSourceFile(layer);
        var data = selectedMediaSourceData(comp, layer, file, "Selected video source ready.");
        if (!data.data.sourceWidth || !data.data.sourceHeight) {
            throw new Error("Select a video footage layer. Audio-only files cannot be interpolated.");
        }
        return data;
    }

    function vocalImportFootage(path) {
        var file = new File(path);
        if (!file.exists) throw new Error("Separated audio file does not exist:\n" + path);
        return app.project.importFile(new ImportOptions(file));
    }

    function targetLayerByIndexName(comp, index, name) {
        var idx = parseInt(index, 10);
        if (!isNaN(idx) && idx >= 1 && idx <= comp.numLayers) {
            var indexedLayer = comp.layer(idx);
            if (!name || indexedLayer.name === name) return indexedLayer;
        }
        if (name) {
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (layer && layer.name === name) return layer;
            }
        }
        if (comp.selectedLayers && comp.selectedLayers.length) return comp.selectedLayers[0];
        if (!isNaN(idx) && idx >= 1 && idx <= comp.numLayers) return comp.layer(idx);
        return null;
    }

    function vocalTargetLayer(comp, index, name) {
        var layer = targetLayerByIndexName(comp, index, name);
        if (layer) return layer;
        throw new Error("Select the original audio/video layer before importing Vocal Remover output.");
    }

    function vocalAddStem(comp, sourceLayer, path, name, alignToInPoint) {
        var footage = vocalImportFootage(path);
        var layer = comp.layers.add(footage);
        layer.name = name;
        try { layer.startTime = alignToInPoint ? sourceLayer.inPoint : sourceLayer.startTime; } catch (ignoreStart) {}
        try { layer.inPoint = sourceLayer.inPoint; } catch (ignoreIn) {}
        try { layer.outPoint = sourceLayer.outPoint; } catch (ignoreOut) {}
        try { layer.moveBefore(sourceLayer); } catch (ignoreMove) {}
        try { layer.audioEnabled = true; } catch (ignoreAudio) {}
        sourceLayer.selected = false;
        layer.selected = true;
        return layer;
    }

    function importVocalRemoverResult(payload) {
        var comp = findCompById(payload.compId) || activeComp("Open the target composition first.");
        var sourceLayer = vocalTargetLayer(comp, payload.layerIndex, payload.layerName);
        var imported = 0;
        var alignToInPoint = !!payload.trimmedInput;

        app.beginUndoGroup("Vocal Remover");
        try {
            vocalAddStem(comp, sourceLayer, payload.instrumentalPath, sourceLayer.name + " [Instrumental]", alignToInPoint);
            imported++;
            if (payload.importVocals && payload.vocalsPath) {
                vocalAddStem(comp, sourceLayer, payload.vocalsPath, sourceLayer.name + " [Vocals]", alignToInPoint);
                imported++;
            }
            if (payload.muteOriginal !== false) {
                try { sourceLayer.audioEnabled = false; } catch (ignoreMuteOriginal) {}
            }
        } finally {
            app.endUndoGroup();
        }

        return ok("Separated audio imported.", { imported: imported });
    }

    function importInterpolatedResult(payload) {
        payload = payload || {};
        var comp = findCompById(payload.compId) || activeComp("Open the target composition first.");
        var sourceLayer = targetLayerByIndexName(comp, payload.layerIndex, payload.layerName);
        var file = new File(String(payload.path || ""));
        if (!file.exists) throw new Error("Interpolated video file does not exist:\n" + file.fsName);
        var importOptions = new ImportOptions(file);
        try {
            if (importOptions.canImportAs(ImportAsType.FOOTAGE)) importOptions.importAs = ImportAsType.FOOTAGE;
        } catch (ignoreInterpImportAs) {}
        var footage = app.project.importFile(importOptions);
        var layer = null;
        app.beginUndoGroup("Import Interpolated Video");
        try {
            layer = comp.layers.add(footage);
            layer.name = (sourceLayer ? sourceLayer.name : fileDisplayName(file)) + " [Interpolated]";
            try { layer.startTime = sourceLayer ? sourceLayer.inPoint : comp.time; } catch (ignoreInterpStart) {}
            try { layer.inPoint = sourceLayer ? sourceLayer.inPoint : comp.time; } catch (ignoreInterpIn) {}
            try {
                layer.outPoint = sourceLayer ? sourceLayer.outPoint : Math.min(comp.duration, comp.time + footage.duration);
            } catch (ignoreInterpOut) {}
            if (sourceLayer) try { layer.moveBefore(sourceLayer); } catch (ignoreInterpMove) {}
            if (sourceLayer && payload.muteOriginal) {
                try { sourceLayer.audioEnabled = false; } catch (ignoreMuteOriginalInterp) {}
                try { sourceLayer.enabled = false; } catch (ignoreDisableOriginalInterp) {}
            }
            try { if (sourceLayer) sourceLayer.selected = false; layer.selected = true; } catch (ignoreSelectInterp) {}
        } finally {
            app.endUndoGroup();
        }
        return ok("Interpolated video imported.", { layerName: layer ? layer.name : "", path: file.fsName });
    }

    function importSfxSound(payload) {
        payload = payload || {};
        var comp = activeComp("Open a composition first.");
        var relativePath = String(payload.path || "");
        if (!relativePath) throw new Error("SFX path is missing.");
        var file = extensionFileFromPayload(relativePath, payload);
        if (!file || !file.exists) {
            file = new File(relativePath);
        }
        if (!file.exists) throw new Error("SFX file does not exist:\n" + file.fsName);
        if (!/\.(mp3|wav|aif|aiff|m4a)$/i.test(file.name)) throw new Error("This SFX file type is not supported by AE.");

        var importOptions = new ImportOptions(file);
        try {
            if (importOptions.canImportAs(ImportAsType.FOOTAGE)) importOptions.importAs = ImportAsType.FOOTAGE;
        } catch (ignoreSfxImportAs) {}

        var layer = null;
        var importedItem = null;
        app.beginUndoGroup("Import SFX Sound");
        try {
            importedItem = app.project.importFile(importOptions);
            layer = comp.layers.add(importedItem);
            layer.name = String(payload.name || fileDisplayName(file));
            try { layer.startTime = comp.time; } catch (ignoreSfxStart) {}
            try { layer.inPoint = comp.time; } catch (ignoreSfxIn) {}
            try { layer.audioEnabled = true; } catch (ignoreSfxAudio) {}
            try { layer.selected = true; } catch (ignoreSfxSelect) {}
        } finally {
            app.endUndoGroup();
        }
        return ok("SFX imported.", { layerName: layer ? layer.name : "", path: file.fsName });
    }

    function cleanSubtitleText(text) {
        return String(text || "")
            .replace(/[ \t\r\f\v]+/g, " ")
            .replace(/\n\s+/g, "\n")
            .replace(/^\s+|\s+$/g, "");
    }

    function styleAutoSubtitleText(textLayer, text, fontSize) {
        var sourceText = textLayer.property("ADBE Text Properties").property("ADBE Text Document");
        var doc = sourceText.value;
        doc.text = text;
        doc.fontSize = fontSize;
        try {
            doc.font = "Arial-BoldMT";
        } catch (ignoreFont) {}
        doc.fillColor = [1, 1, 1];
        doc.applyFill = true;
        doc.applyStroke = true;
        doc.strokeColor = [0, 0, 0];
        doc.strokeWidth = Math.max(2, Math.round(fontSize * 0.045));
        doc.justification = ParagraphJustification.CENTER_JUSTIFY;
        try {
            doc.strokeOverFill = false;
            doc.tracking = 0;
            doc.fauxBold = true;
            doc.fauxItalic = false;
            doc.allCaps = false;
        } catch (ignoreStyle) {}
        sourceText.setValue(doc);
    }

    function positionAutoSubtitle(textLayer, comp, bottomPercent) {
        var transform = textLayer.property("ADBE Transform Group");
        transform.property("ADBE Position").setValue([comp.width / 2, comp.height * (bottomPercent / 100)]);
        transform.property("ADBE Anchor Point").setValue([0, 0]);
    }

    function applyAutoSubtitles(payload) {
        var captions = payload.captions || [];
        if (!captions.length) throw new Error("No captions were passed to After Effects.");

        var comp = findCompById(payload.compId) || activeComp("Open the target composition first.");
        var layerStartTime = Number(payload.layerStartTime) || 0;
        var layerInPoint = Number(payload.layerInPoint);
        var layerOutPoint = Number(payload.layerOutPoint);
        var layerStretch = Number(payload.layerStretch);
        var timeScale = isNaN(layerStretch) || layerStretch === 0 ? 1 : layerStretch / 100;
        var timingOffset = Number(payload.timingOffset) || 0;
        var fontSize = Number(payload.fontSize) || 56;
        var bottomPercent = Number(payload.bottomPercent) || 86;
        var count = 0;

        app.beginUndoGroup("Auto Subtitles");
        try {
            for (var i = captions.length - 1; i >= 0; i--) {
                var caption = captions[i];
                var text = cleanSubtitleText(caption.text);
                if (!text) continue;

                var start = layerStartTime + (Number(caption.start) * timeScale) + timingOffset;
                var end = layerStartTime + (Number(caption.end) * timeScale) + timingOffset;
                if (isNaN(start) || isNaN(end) || end <= start) continue;

                if (!isNaN(layerInPoint)) start = Math.max(start, layerInPoint);
                if (!isNaN(layerOutPoint)) end = Math.min(end, layerOutPoint);
                start = Math.max(0, Math.min(comp.duration, start));
                end = Math.max(0, Math.min(comp.duration, end));
                if (end <= start) continue;

                var textLayer = comp.layers.addText(text);
                textLayer.name = "WORKFLOW SUBTITLE " + (i + 1);
                textLayer.label = 14;
                textLayer.inPoint = start;
                textLayer.outPoint = end;
                styleAutoSubtitleText(textLayer, text, fontSize);
                positionAutoSubtitle(textLayer, comp, bottomPercent);
                count++;
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Created " + count + " subtitle layer(s).", { count: count });
    }

    function bgPad(value, digits) {
        var text = String(value);
        while (text.length < digits) text = "0" + text;
        return text;
    }

    function bgStamp() {
        var d = new Date();
        return d.getFullYear() +
            bgPad(d.getMonth() + 1, 2) +
            bgPad(d.getDate(), 2) + "_" +
            bgPad(d.getHours(), 2) +
            bgPad(d.getMinutes(), 2) +
            bgPad(d.getSeconds(), 2) + "_" +
            bgPad(d.getMilliseconds(), 3);
    }

    function bgOutputRoot() {
        var base = new Folder(Folder.userData.fsName + "/WFV3BackgroundRemover");
        if (!base.exists && !base.create()) throw new Error("Could not create the background remover data folder.");
        var root = new Folder(base.fsName + "/outputs");
        if (!root.exists && !root.create()) throw new Error("Could not create the background remover output folder.");
        return root;
    }

    function bgMakeJobFolder() {
        var folder = new Folder(bgOutputRoot().fsName + "/Cutout_" + bgStamp());
        if (!folder.create()) throw new Error("Could not create a background remover job folder.");
        return folder;
    }

    function bgSourceFile(layer) {
        try {
            if (layer.source && layer.source.file && layer.source.file.exists) return layer.source.file;
        } catch (ignore) {}
        return null;
    }

    function bgImageExtension(path) {
        var text = String(path || "").replace(/\\/g, "/").toLowerCase();
        var dot = text.lastIndexOf(".");
        return dot >= 0 ? text.substr(dot + 1) : "";
    }

    function bgIsSupportedImage(path) {
        var ext = bgImageExtension(path);
        return ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "tif" ||
            ext === "tiff" || ext === "bmp" || ext === "webp";
    }

    function bgSelectedLayer(comp) {
        if (!comp.selectedLayers || comp.selectedLayers.length !== 1) {
            throw new Error("Select exactly one image or footage layer for Auto BG Remover.");
        }
        var layer = comp.selectedLayers[0];
        if (!layer.hasVideo) throw new Error("The selected layer has no pixels to process.");
        if (layer.locked) throw new Error("Unlock the selected layer first.");
        return layer;
    }

    function bgSelectedLayerForImport(comp, expectedIndex, expectedName) {
        var layer = bgSelectedLayer(comp);
        if (expectedIndex && layer.index !== expectedIndex) {
            throw new Error("Keep the prepared layer selected before importing the cutout.");
        }
        if (expectedName && layer.name !== expectedName) {
            throw new Error("The selected layer changed after preparation. Run Auto BG Remover again.");
        }
        return layer;
    }

    function bgRememberSoloStates(comp) {
        var states = [];
        for (var i = 1; i <= comp.numLayers; i++) states.push(comp.layer(i).solo);
        return states;
    }

    function bgRestoreSoloStates(comp, states) {
        for (var i = 1; i <= comp.numLayers && i <= states.length; i++) {
            comp.layer(i).solo = states[i - 1];
        }
    }

    function bgSoloLayer(comp, layer) {
        for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).solo = false;
        layer.solo = true;
    }

    function bgPrepareFrameInput(comp, layer, folder) {
        var input = new File(folder.fsName + "/input_frame.png");
        var oldTime = comp.time;
        var soloStates = bgRememberSoloStates(comp);
        try {
            bgSoloLayer(comp, layer);
            comp.saveFrameToPng(comp.time, input);
        } finally {
            bgRestoreSoloStates(comp, soloStates);
            comp.time = oldTime;
        }
        if (!input.exists) throw new Error("After Effects did not create the frame PNG.");
        return input.fsName;
    }

    function prepareBgRemoveInput(payload) {
        var comp = activeComp("Open a composition first.");
        var layer = bgSelectedLayer(comp);
        var mode = String(payload.mode || "auto");
        var file = bgSourceFile(layer);
        var useSource = false;
        var folder = bgMakeJobFolder();
        var inputPath;
        var outputFile = new File(folder.fsName + "/background_removed.png");

        if (mode === "source") {
            if (!file || !bgIsSupportedImage(file.fsName)) {
                throw new Error("The selected layer does not use a supported image source file. Choose Current Comp Frame.");
            }
            useSource = true;
        } else if (mode === "frame") {
            useSource = false;
        } else {
            useSource = !!(file && bgIsSupportedImage(file.fsName));
        }

        inputPath = useSource ? file.fsName : bgPrepareFrameInput(comp, layer, folder);

        return ok("Prepared " + (useSource ? "source image" : "current comp frame") + " for Auto BG Remover.", {
            compName: comp.name,
            inputMode: useSource ? "source" : "frame",
            inputPath: inputPath,
            outputPath: outputFile.fsName,
            jobFolder: folder.fsName,
            layerIndex: layer.index,
            layerName: layer.name,
            compWidth: comp.width,
            compHeight: comp.height
        });
    }

    function bgImportFootage(path) {
        var file = new File(path);
        if (!file.exists) throw new Error("The background output file does not exist:\n" + path);
        return app.project.importFile(new ImportOptions(file));
    }

    function bgMakeBackup(layer) {
        var backup = layer.duplicate();
        backup.name = layer.name + " [Original Backup]";
        backup.enabled = false;
        backup.selected = false;
        return backup;
    }

    function bgReplaceSource(layer, footage, makeLayerBackup) {
        var oldName = layer.name;
        if (makeLayerBackup) bgMakeBackup(layer);
        if (!layer.replaceSource) throw new Error("The selected layer source cannot be replaced.");
        layer.replaceSource(footage, false);
        layer.name = oldName + " [BG Removed]";
        layer.selected = true;
    }

    function bgAddCompFrameCutout(comp, layer, footage, hideOriginal) {
        var cutout = comp.layers.add(footage);
        cutout.name = layer.name + " [BG Removed]";
        cutout.startTime = comp.displayStartTime;
        cutout.inPoint = layer.inPoint;
        cutout.outPoint = layer.outPoint;
        cutout.moveBefore(layer);
        if (hideOriginal !== false) layer.enabled = false;
        layer.selected = false;
        cutout.selected = true;
    }

    function importBgRemoveResult(payload) {
        var comp = activeComp("Open the target composition first.");
        var layer = bgSelectedLayerForImport(comp, parseInt(payload.layerIndex, 10), payload.layerName);
        var footage = bgImportFootage(payload.outputPath);
        var mode = String(payload.inputMode || "source");

        app.beginUndoGroup("Auto BG Remover");
        try {
            if (mode === "frame") bgAddCompFrameCutout(comp, layer, footage, payload.hideOriginal);
            else bgReplaceSource(layer, footage, payload.backup !== false);
        } finally {
            app.endUndoGroup();
        }

        return ok("Background removed and imported.", {
            outputPath: payload.outputPath,
            mode: mode
        });
    }

    function duplicateLayers() {
        var comp = activeComp();
        requireSelected(comp);
        var origLayers = selectedLayersCopy(comp);
        var duplicatedLayers = [];
        app.beginUndoGroup("Duplicate");
        try {
            for (var i = 0; i < origLayers.length; i++) {
                var newLayer = origLayers[i].duplicate();
                duplicatedLayers.push(newLayer);
                origLayers[i].selected = false;
            }
            for (var k = 0; k < duplicatedLayers.length; k++) duplicatedLayers[k].selected = true;
        } finally {
            app.endUndoGroup();
        }
        return ok("Duplicated " + duplicatedLayers.length + " layer(s).");
    }

    function resetTransform() {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        app.beginUndoGroup("Reset Transform");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                setPropertyValue(layer.property("Position"), [comp.width / 2, comp.height / 2], comp);
                setPropertyValue(layer.property("Scale"), [100, 100], comp);
                setPropertyValue(layer.property("Rotation"), 0, comp);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Transform reset.");
    }

    function resetAnchor() {
        var comp = activeComp();
        requireSelected(comp);
        var selected = selectedLayersCopy(comp);
        app.beginUndoGroup("Center Anchor");
        try {
            for (var i = 0; i < selected.length; i++) {
                var layer = selected[i];
                if (layer.source) setPropertyValue(layer.property("Anchor Point"), [layer.source.width / 2, layer.source.height / 2], comp);
            }
        } finally {
            app.endUndoGroup();
        }
        return ok("Anchor reset.");
    }

    function beatClamp(value, minValue, maxValue) {
        if (value < minValue) return minValue;
        if (value > maxValue) return maxValue;
        return value;
    }

    function beatPercentile(values, percent) {
        if (!values || values.length === 0) return 0;
        var sorted = [];
        for (var i = 0; i < values.length; i++) sorted.push(values[i]);
        sorted.sort(function (a, b) { return a - b; });
        var index = Math.floor((sorted.length - 1) * beatClamp(percent, 0, 1));
        return sorted[index] || 0;
    }

    function beatSmooth(values, radius) {
        var out = [];
        for (var i = 0; i < values.length; i++) {
            var start = Math.max(0, i - radius);
            var end = Math.min(values.length - 1, i + radius);
            var sum = 0;
            var count = 0;
            for (var j = start; j <= end; j++) {
                sum += values[j];
                count++;
            }
            out.push(count ? sum / count : values[i]);
        }
        return out;
    }

    function beatStyleConfig(style) {
        style = String(style || "").toLowerCase();
        if (style === "fast" || style === "phonk") {
            return { name: "Option 2 - Fast Beats", gap: 0.16, minInterval: 0.13, maxInterval: 0.58, smoothRadius: 1, lookback: 1, peakP: 0.70, peakRel: 0.24, promP: 0.58, promRel: 0.11, promMin: 0.045, attackWindow: 0.22, startRiseRel: 0.12, riseP: 0.58, riseRel: 0.08 };
        }
        if (style === "sensitive") {
            return { name: "Option 3 - Small Beats", gap: 0.20, minInterval: 0.16, maxInterval: 0.72, smoothRadius: 1, lookback: 1, peakP: 0.60, peakRel: 0.18, promP: 0.48, promRel: 0.075, promMin: 0.025, attackWindow: 0.30, startRiseRel: 0.08, riseP: 0.48, riseRel: 0.045 };
        }
        return { name: "Option 1 - Normal", gap: 0.34, minInterval: 0.28, maxInterval: 1.08, smoothRadius: 2, lookback: 2, peakP: 0.78, peakRel: 0.34, promP: 0.70, promRel: 0.16, promMin: 0.075, attackWindow: 0.38, startRiseRel: 0.16, riseP: 0.68, riseRel: 0.10 };
    }

    function beatWindowMinIndex(values, start, end) {
        var from = beatClamp(start, 0, values.length - 1);
        var to = beatClamp(end, from, values.length - 1);
        var best = from;
        var bestValue = values[from];
        for (var i = from + 1; i <= to; i++) {
            if (values[i] <= bestValue) {
                bestValue = values[i];
                best = i;
            }
        }
        return best;
    }

    function beatIsPeak(values, index) {
        if (index <= 0 || index >= values.length - 1) return false;
        return (values[index] >= values[index - 1] && values[index] > values[index + 1]) ||
            (values[index] > values[index - 1] && values[index] >= values[index + 1]);
    }

    function beatAttackStartFromPeak(smoothed, onset, peakIndex, frame, cfg) {
        var attackFrames = Math.max(2, Math.round((cfg.attackWindow || 0.3) / frame));
        var searchStart = Math.max(1, peakIndex - attackFrames);
        var valley = beatWindowMinIndex(smoothed, searchStart, peakIndex);
        var maxRise = 0;
        for (var r = valley + 1; r <= peakIndex; r++) {
            if (onset[r] > maxRise) maxRise = onset[r];
        }
        if (maxRise <= 0) return valley;
        var trigger = maxRise * (cfg.startRiseRel || 0.24);
        for (var i = valley + 1; i <= peakIndex; i++) {
            if (onset[i] >= trigger && smoothed[i] > smoothed[valley]) {
                return Math.max(valley, i - 1);
            }
        }
        return valley;
    }

    function beatEventLocalRise(onset, startIndex, peakIndex) {
        var best = 0;
        for (var i = Math.max(0, startIndex); i <= peakIndex && i < onset.length; i++) {
            if (onset[i] > best) best = onset[i];
        }
        return best;
    }

    function beatReadAmplitudeSamples(comp, ampProp) {
        var frame = comp.frameDuration || (1 / 30);
        var times = [];
        var values = [];
        var duration = comp.duration || 0;
        for (var t = 0; t <= duration + frame * 0.5; t += frame) {
            var v = 0;
            try { v = parseFloat(ampProp.valueAtTime(t, false)); } catch (ignoreValue) { v = 0; }
            if (isNaN(v) || v < 0) v = 0;
            values.push(v);
            times.push(t);
        }
        return { frame: frame, times: times, values: values };
    }

    function beatRisingEdgeEvents(smoothed, onset, frame, cfg, baseline, maxAmp, maxOnset, promThreshold) {
        var events = [];
        if (!smoothed || smoothed.length < 3) return events;
        var riseValues = [];
        for (var r = 0; r < onset.length; r++) if (onset[r] > 0) riseValues.push(onset[r]);
        var riseThreshold = Math.max(beatPercentile(riseValues, cfg.riseP || 0.60), maxOnset * (cfg.riseRel || 0.08), maxAmp * 0.01);
        var maxLookahead = Math.max(2, Math.round((cfg.attackWindow || 0.3) / frame));
        for (var i = 2; i < smoothed.length - 1; i++) {
            var wasFalling = smoothed[i - 1] <= smoothed[i - 2];
            var startsRising = smoothed[i] > smoothed[i - 1] && onset[i] >= riseThreshold;
            if (!wasFalling || !startsRising) continue;
            var startIndex = Math.max(0, i - 1);
            var peakIndex = i;
            for (var p = i + 1; p <= Math.min(smoothed.length - 1, i + maxLookahead); p++) {
                if (smoothed[p] >= smoothed[peakIndex]) peakIndex = p;
                if (p > i + 1 && smoothed[p] < smoothed[p - 1] && smoothed[p - 1] >= smoothed[peakIndex]) break;
            }
            var prominence = smoothed[peakIndex] - smoothed[i - 1];
            if (prominence < promThreshold * 0.55 && smoothed[peakIndex] < baseline + (maxAmp - baseline) * (cfg.peakRel || 0.24)) continue;
            var localRise = beatEventLocalRise(onset, startIndex, peakIndex);
            var score = (prominence / Math.max(1, maxAmp - baseline)) * 0.58 +
                (smoothed[peakIndex] / Math.max(1, maxAmp)) * 0.25 +
                (maxOnset > 0 ? (localRise / maxOnset) * 0.17 : 0);
            events.push({ markerIndex: startIndex, peakIndex: peakIndex, startIndex: startIndex, score: score });
        }
        return events;
    }

    function beatAttackIndex(smoothed, onset, index, attackFrames) {
        var start = Math.max(1, index - Math.max(1, attackFrames || 1) - 2);
        var best = index;
        var bestRise = -1;
        for (var i = start; i <= index; i++) {
            if (onset[i] > bestRise) {
                bestRise = onset[i];
                best = i;
            }
        }
        while (best > 1 && smoothed[best - 1] < smoothed[best] && onset[best - 1] > bestRise * 0.35) {
            best--;
        }
        return Math.max(0, best - Math.max(0, attackFrames || 0));
    }

    function beatDominantInterval(candidates, frame, cfg) {
        if (!candidates || candidates.length < 2) return Math.max(1, Math.round(cfg.gap / frame));
        var top = [];
        var copy = candidates.slice(0);
        copy.sort(function (a, b) { return b.score - a.score; });
        var topCount = Math.min(80, copy.length);
        for (var i = 0; i < topCount; i++) top.push(copy[i]);
        var minFrames = Math.max(1, Math.round(cfg.minInterval / frame));
        var maxFrames = Math.max(minFrames + 1, Math.round(cfg.maxInterval / frame));
        var bins = {};
        var bestKey = "";
        var bestScore = -1;
        for (var a = 0; a < top.length; a++) {
            for (var b = a + 1; b < top.length; b++) {
                var diff = Math.abs(top[b].beatIndex - top[a].beatIndex);
                while (diff > maxFrames) diff = Math.round(diff / 2);
                if (diff < minFrames || diff > maxFrames) continue;
                var key = String(diff);
                var score = (bins[key] || 0) + top[a].score + top[b].score;
                bins[key] = score;
                if (score > bestScore) {
                    bestScore = score;
                    bestKey = key;
                }
            }
        }
        var interval = parseInt(bestKey, 10);
        if (isNaN(interval) || interval < minFrames) interval = Math.max(minFrames, Math.round(cfg.gap / frame));
        return interval;
    }

    function beatNearestCandidate(candidates, gridIndex, snapFrames) {
        var best = null;
        var bestScore = -999999;
        for (var i = 0; i < candidates.length; i++) {
            var dist = Math.abs(candidates[i].beatIndex - gridIndex);
            if (dist > snapFrames) continue;
            var score = candidates[i].score - (dist / Math.max(1, snapFrames)) * 0.35;
            if (score > bestScore) {
                bestScore = score;
                best = candidates[i];
            }
        }
        return best;
    }

    function beatGridScore(candidates, phase, intervalFrames, snapFrames, maxIndex) {
        var score = 0;
        var count = 0;
        for (var grid = phase; grid <= maxIndex; grid += intervalFrames) {
            var near = beatNearestCandidate(candidates, grid, snapFrames);
            if (near) {
                score += near.score * (1 - Math.min(1, Math.abs(near.beatIndex - grid) / Math.max(1, snapFrames)));
                count++;
            }
        }
        return score + count * 0.03;
    }

    function generateSmartBeatTimes(comp, ampProp, style) {
        var cfg = beatStyleConfig(style);
        var samples = beatReadAmplitudeSamples(comp, ampProp);
        var frame = samples.frame;
        var times = samples.times;
        var values = samples.values;
        if (values.length < 3) return { name: cfg.name, times: [] };

        var smoothed = beatSmooth(values, cfg.smoothRadius);
        var onset = [];
        var maxAmp = 0;
        var maxOnset = 0;
        for (var i = 0; i < smoothed.length; i++) {
            if (smoothed[i] > maxAmp) maxAmp = smoothed[i];
            var prev = smoothed[Math.max(0, i - cfg.lookback)];
            var rise = Math.max(0, smoothed[i] - prev);
            onset.push(rise);
            if (rise > maxOnset) maxOnset = rise;
        }
        if (maxAmp <= 0) return { name: cfg.name, times: [] };

        var baseline = beatPercentile(smoothed, 0.20);
        var peakThreshold = Math.max(beatPercentile(smoothed, cfg.peakP), baseline + (maxAmp - baseline) * cfg.peakRel);
        var bigThreshold = Math.max(beatPercentile(smoothed, cfg.bigP), baseline + (maxAmp - baseline) * 0.55);
        var peakWindow = Math.max(2, Math.round((cfg.attackWindow || 0.3) / frame) * 2);
        var potential = [];
        var prominences = [];
        var maxProminence = 0;
        for (var c = 1; c < smoothed.length - 1; c++) {
            if (!beatIsPeak(smoothed, c)) continue;
            var lowIndex = beatWindowMinIndex(smoothed, Math.max(0, c - peakWindow), c);
            var prominence = smoothed[c] - smoothed[lowIndex];
            if (prominence <= 0) continue;
            potential.push({ peakIndex: c, lowIndex: lowIndex, prominence: prominence });
            prominences.push(prominence);
            if (prominence > maxProminence) maxProminence = prominence;
        }
        if (potential.length === 0) return { name: cfg.name, times: [] };

        var promThreshold = Math.max(beatPercentile(prominences, cfg.promP), (maxAmp - baseline) * cfg.promRel, maxAmp * cfg.promMin);
        var events = beatRisingEdgeEvents(smoothed, onset, frame, cfg, baseline, maxAmp, maxOnset, promThreshold);
        var seenRise = {};
        for (var e = 0; e < events.length; e++) seenRise[events[e].peakIndex] = true;
        for (var p = 0; p < potential.length; p++) {
            var peak = potential[p];
            if (seenRise[peak.peakIndex]) continue;
            var peakValue = smoothed[peak.peakIndex];
            var isMajor = (peakValue >= peakThreshold && peak.prominence >= promThreshold) ||
                (peakValue >= bigThreshold && peak.prominence >= promThreshold * 0.55);
            if (!isMajor) continue;
            var startIndex = beatAttackStartFromPeak(smoothed, onset, peak.peakIndex, frame, cfg);
            var localRise = beatEventLocalRise(onset, startIndex, peak.peakIndex);
            var score = (peak.prominence / Math.max(1, maxProminence)) * 0.55 +
                (peakValue / Math.max(1, maxAmp)) * 0.35 +
                (maxOnset > 0 ? (localRise / maxOnset) * 0.10 : 0);
            events.push({ markerIndex: startIndex, peakIndex: peak.peakIndex, startIndex: startIndex, score: score });
        }

        if (events.length === 0) {
            potential.sort(function (a, b) { return b.prominence - a.prominence; });
            var fallbackCount = Math.min(20, potential.length);
            for (var fb = 0; fb < fallbackCount; fb++) {
                var fbPeak = potential[fb];
                if (fbPeak.prominence < promThreshold * 0.45 && smoothed[fbPeak.peakIndex] < peakThreshold * 0.78) continue;
                var fbStart = beatAttackStartFromPeak(smoothed, onset, fbPeak.peakIndex, frame, cfg);
                events.push({
                    markerIndex: fbStart,
                    peakIndex: fbPeak.peakIndex,
                    startIndex: fbStart,
                    score: (fbPeak.prominence / Math.max(1, maxProminence)) * 0.75 + (smoothed[fbPeak.peakIndex] / Math.max(1, maxAmp)) * 0.25
                });
            }
        }
        if (events.length === 0) return { name: cfg.name, times: [] };

        events.sort(function (a, b) {
            if (a.markerIndex === b.markerIndex) return b.score - a.score;
            return a.markerIndex - b.markerIndex;
        });
        var cleaned = [];
        var minFrames = Math.max(1, Math.round(cfg.gap / frame));
        for (var si = 0; si < events.length; si++) {
            var event = events[si];
            if (cleaned.length === 0 || event.markerIndex - cleaned[cleaned.length - 1].markerIndex >= minFrames) {
                cleaned.push(event);
            } else if (event.score > cleaned[cleaned.length - 1].score) {
                cleaned[cleaned.length - 1] = event;
            }
        }

        var beatTimes = [];
        for (var bt = 0; bt < cleaned.length; bt++) {
            var timeIndex = beatClamp(cleaned[bt].markerIndex, 0, times.length - 1);
            beatTimes.push(times[timeIndex]);
        }
        return { name: cfg.name, times: beatTimes };
    }

    function beatEffectParade(layer) {
        if (!layer) return null;
        try {
            return layer.property("ADBE Effect Parade") || layer.property("Effects");
        } catch (ignoreEffects) {}
        return null;
    }

    function beatSliderFromEffect(effect) {
        if (!effect) return null;
        var slider = null;
        try { slider = effect.property("ADBE Slider Control-0001"); } catch (ignoreMatchSlider) {}
        if (!slider) {
            try { slider = effect.property("Slider"); } catch (ignoreNamedSlider) {}
        }
        if (!slider) {
            try {
                for (var i = 1; i <= effect.numProperties; i++) {
                    var prop = effect.property(i);
                    if (prop && typeof prop.valueAtTime === "function") {
                        slider = prop;
                        break;
                    }
                }
            } catch (ignoreSliderScan) {}
        }
        return slider;
    }

    function beatAudioAmplitudeSlider(layer) {
        var effects = beatEffectParade(layer);
        if (!effects) return null;
        var sliders = [];
        var namedBoth = null;
        for (var i = 1; i <= effects.numProperties; i++) {
            var effect = effects.property(i);
            if (!effect) continue;
            var slider = beatSliderFromEffect(effect);
            if (!slider) continue;
            sliders.push(slider);
            var effectName = String(effect.name || "");
            if (/both\s*channels/i.test(effectName)) namedBoth = slider;
        }
        if (namedBoth) return namedBoth;
        if (sliders.length >= 3) {
            var layerName = String(layer.name || "");
            var looksLikeAmplitude = /audio|amplitude/i.test(layerName);
            try { if (layer.nullLayer) looksLikeAmplitude = true; } catch (ignoreNullLayer) {}
            if (looksLikeAmplitude) return sliders[2];
        }
        return null;
    }

    function findAudioAmplitudeLayer(comp) {
        var selected = selectedLayersCopy(comp);
        for (var i = 0; i < selected.length; i++) {
            if (beatAudioAmplitudeSlider(selected[i])) return selected[i];
        }
        for (var j = 1; j <= comp.numLayers; j++) {
            var layer = comp.layer(j);
            if (layer && beatAudioAmplitudeSlider(layer)) return layer;
        }
        return null;
    }

    function beatLayerHasAudio(layer) {
        if (!layer) return false;
        try { if (layer.hasAudio) return true; } catch (ignoreHasAudio) {}
        try { if (layer.source && layer.source.hasAudio) return true; } catch (ignoreSourceAudio) {}
        return false;
    }

    function selectedAudioSourceLayer(comp) {
        var selected = selectedLayersCopy(comp);
        for (var i = 0; i < selected.length; i++) {
            if (!beatAudioAmplitudeSlider(selected[i]) && beatLayerHasAudio(selected[i])) return selected[i];
        }
        return null;
    }

    function findConvertAudioCommandId() {
        var names = [
            "Convert Audio to Keyframes",
            "Audio in Keyframes konvertieren",
            "Convertir les donn\u00e9es audio en images cl\u00e9s",
            "Converti audio in fotogrammi chiave",
            "Convertir audio en fotogramas clave",
            "Converter \u00e1udio em quadros-chave",
            "Converter \u00e1udio em quadros chave",
            "\u30aa\u30fc\u30c7\u30a3\u30aa\u3092\u30ad\u30fc\u30d5\u30ec\u30fc\u30e0\u306b\u5909\u63db",
            "\uc624\ub514\uc624\ub97c \ud0a4\ud504\ub808\uc784\uc73c\ub85c \ubcc0\ud658",
            "\u041f\u0440\u0435\u043e\u0431\u0440\u0430\u0437\u043e\u0432\u0430\u0442\u044c \u0430\u0443\u0434\u0438\u043e \u0432 \u043a\u043b\u044e\u0447\u0435\u0432\u044b\u0435 \u043a\u0430\u0434\u0440\u044b",
            "\u041a\u043e\u043d\u0432\u0435\u0440\u0442\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u0430\u0443\u0434\u0438\u043e \u0432 \u043a\u043b\u044e\u0447\u0435\u0432\u044b\u0445 \u043a\u0430\u0434\u0440\u043e\u0432",
            "\u5c06\u97f3\u9891\u8f6c\u6362\u4e3a\u5173\u952e\u5e27",
            "\u5c07\u97f3\u8a0a\u8f49\u63db\u70ba\u95dc\u9375\u5f71\u683c",
            "\u062a\u062d\u0648\u064a\u0644 \u0627\u0644\u0635\u0648\u062a \u0625\u0644\u0649 \u0625\u0637\u0627\u0631\u0627\u062a \u0645\u0641\u062a\u0627\u062d\u064a\u0629",
            "\u062a\u062d\u0648\u064a\u0644 \u0627\u0644\u0635\u0648\u062a \u0625\u0644\u0649 \u0625\u0637\u0627\u0631\u0627\u062a \u0631\u0626\u064a\u0633\u064a\u0629"
        ];
        for (var i = 0; i < names.length; i++) {
            try {
                var id = app.findMenuCommandId(names[i]);
                if (id) return id;
            } catch (ignoreCommandName) {}
        }
        return 0;
    }

    function layerInList(list, layer) {
        for (var i = 0; i < list.length; i++) {
            if (list[i] === layer) return true;
        }
        return false;
    }

    function newestAudioAmplitudeLayer(comp, beforeLayers) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (layer && !layerInList(beforeLayers, layer) && beatAudioAmplitudeSlider(layer)) return layer;
        }
        return findAudioAmplitudeLayer(comp);
    }

    function convertAudioToAmplitudeForLayer(comp, sourceLayer) {
        var commandId = findConvertAudioCommandId();
        if (!commandId) return null;
        var beforeLayers = [];
        for (var b = 1; b <= comp.numLayers; b++) beforeLayers.push(comp.layer(b));
        var selectedBefore = selectedLayersCopy(comp);
        var audioStates = [];
        try {
            try { comp.openInViewer(); } catch (ignoreViewer) {}
            for (var i = 1; i <= comp.numLayers; i++) {
                var layer = comp.layer(i);
                if (!layer) continue;
                try { layer.selected = false; } catch (ignoreDeselect) {}
                if (beatLayerHasAudio(layer)) {
                    var state = null;
                    try { state = layer.audioEnabled; } catch (ignoreReadAudioState) {}
                    audioStates.push({ layer: layer, audioEnabled: state });
                    try { layer.audioEnabled = (layer === sourceLayer); } catch (ignoreSetAudioState) {}
                }
            }
            try { sourceLayer.audioEnabled = true; } catch (ignoreEnableSourceAudio) {}
            try { sourceLayer.selected = true; } catch (ignoreSelectSource) {}
            app.executeCommand(commandId);
        } finally {
            for (var a = 0; a < audioStates.length; a++) {
                if (audioStates[a].audioEnabled !== null) {
                    try { audioStates[a].layer.audioEnabled = audioStates[a].audioEnabled; } catch (ignoreRestoreAudioState) {}
                }
            }
            for (var d = 1; d <= comp.numLayers; d++) {
                try { comp.layer(d).selected = false; } catch (ignoreClearSelection) {}
            }
            for (var s = 0; s < selectedBefore.length; s++) {
                try { selectedBefore[s].selected = true; } catch (ignoreRestoreSelection) {}
            }
        }
        return newestAudioAmplitudeLayer(comp, beforeLayers);
    }

    function audioAmplitudeLayerForBeat(comp) {
        var sourceLayer = selectedAudioSourceLayer(comp);
        if (sourceLayer) {
            var converted = convertAudioToAmplitudeForLayer(comp, sourceLayer);
            if (converted) return converted;
        }
        var existing = findAudioAmplitudeLayer(comp);
        if (existing) return existing;
        throw new Error("Select a video or audio layer with sound, or keep an Audio Amplitude layer in the comp.");
    }

    function clearMarkerProperty(markerProp) {
        if (!markerProp) return;
        while (markerProp.numKeys > 0) markerProp.removeKey(1);
    }

    function autoBeatGenerate(payload) {
        var comp = activeComp();
        payload = payload || {};
        var style = String(payload.style || "smooth").toLowerCase();
        if (style === "phonk") style = "fast";
        if (style !== "fast" && style !== "sensitive") style = "normal";
        var count = 0;
        var modeName = "";
        app.beginUndoGroup("Auto Beat Markers");
        try {
            var layer = audioAmplitudeLayerForBeat(comp);
            var markerProp = comp.markerProperty;
            clearMarkerProperty(markerProp);
            var ampProp = beatAudioAmplitudeSlider(layer);
            if (!ampProp) throw new Error("Could not read the Audio Amplitude slider.");
            var smart = generateSmartBeatTimes(comp, ampProp, style);
            modeName = smart.name;
            for (var b = 0; b < smart.times.length; b++) {
                markerProp.setValueAtTime(smart.times[b], new MarkerValue(String(b + 1)));
                count++;
            }
        } finally {
            app.endUndoGroup();
        }
        return ok((modeName ? modeName + ": " : "") + "Generated " + count + " comp marker(s).");
    }

    function autoBeatClear(payload) {
        var comp = activeComp();
        app.beginUndoGroup("Clear Beat Markers");
        try {
            clearMarkerProperty(comp.markerProperty);
        } finally {
            app.endUndoGroup();
        }
        return ok("Beat markers deleted.");
    }

    function searchMusic(payload) {
        var query = encodeURIComponent(String(payload.query || ""));
        if (!query) throw new Error("Enter a search term.");
        var service = String(payload.service || "Google");
        var url = "https://www.google.com/search?q=" + query;
        if (service === "Spotify") url = "https://open.spotify.com/search/" + query;
        else if (service === "YouTube") url = "https://www.youtube.com/results?search_query=" + query;
        else if (service === "TikTok") url = "https://www.tiktok.com/search?q=" + query;
        else if (service === "Instagram") url = "https://www.instagram.com/explore/tags/" + query;
        else if (service === "Facebook") url = "https://www.facebook.com/search/top?q=" + query;
        else if (service === "SoundCloud") url = "https://soundcloud.com/search/sounds?q=" + query;
        openURL(url);
        return ok("Search opened.");
    }

    function openFolderPath(payload) {
        var raw = String(payload.path || "");
        if (!raw) throw new Error("No folder path.");
        raw = raw.replace(/\\/g, "/");
        var folder = new Folder(raw);
        if (!folder.exists) throw new Error("Folder not found: " + raw);
        var opened = folder.execute();
        if (opened === false) throw new Error("Could not open folder.");
        return ok("Folder opened.");
    }

    function clampNumber(value, fallback, min, max) {
        var n = parseFloat(value);
        if (isNaN(n)) n = fallback;
        if (n < min) n = min;
        if (n > max) n = max;
        return n;
    }

    function canEaseProperty(prop) {
        try {
            if (!(prop && prop.propertyType === PropertyType.PROPERTY && prop.canVaryOverTime && prop.numKeys && prop.numKeys > 0)) return false;
            prop.keyInTemporalEase(1);
            prop.keyOutTemporalEase(1);
            return true;
        } catch (e) {
            return false;
        }
    }

    function pushUniqueProperty(list, prop) {
        if (!canEaseProperty(prop)) return;
        for (var i = 0; i < list.length; i++) {
            if (list[i] === prop) return;
        }
        list.push(prop);
    }

    function collectKeyframedProperties(group, list) {
        if (!group || !group.numProperties) return;
        for (var i = 1; i <= group.numProperties; i++) {
            var child = null;
            try {
                child = group.property(i);
            } catch (e) {
                child = null;
            }
            if (!child) continue;
            if (canEaseProperty(child)) {
                pushUniqueProperty(list, child);
            } else {
                collectKeyframedProperties(child, list);
            }
        }
    }

    function selectedEaseProperties(comp) {
        var props = [];
        try {
            var selectedProps = comp.selectedProperties || [];
            for (var i = 0; i < selectedProps.length; i++) {
                if (canEaseProperty(selectedProps[i])) {
                    pushUniqueProperty(props, selectedProps[i]);
                } else {
                    collectKeyframedProperties(selectedProps[i], props);
                }
            }
        } catch (ignoreSelectedProps) {}
        if (props.length > 0) return props;
        var layers = selectedLayersCopy(comp);
        for (var l = 0; l < layers.length; l++) {
            collectKeyframedProperties(layers[l], props);
        }
        return props;
    }

    function isSpatialProperty(prop) {
        try {
            return prop.propertyValueType === PropertyValueType.TwoD_SPATIAL || prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL;
        } catch (e) {
            return false;
        }
    }

    function propertyDimension(prop) {
        if (isSpatialProperty(prop)) return 1;
        var value = null;
        try {
            value = prop.value;
        } catch (e) {
            value = null;
        }
        return isArray(value) ? Math.max(1, value.length) : 1;
    }

    function easeArray(prop, speed, influence) {
        var dim = propertyDimension(prop);
        var arr = [];
        for (var i = 0; i < dim; i++) {
            arr.push(new KeyframeEase(speed, influence));
        }
        return arr;
    }

    function flowCurveFromPayload(payload) {
        payload = payload || {};
        var raw = payload.value;
        var fallback = [0.5, 0, 0.5, 1];
        var limit = 1000000;
        if (!isArray(raw) || raw.length !== 4) raw = fallback;
        return [
            clampNumber(raw[0], fallback[0], -limit, limit),
            clampNumber(raw[1], fallback[1], -limit, limit),
            clampNumber(raw[2], fallback[2], -limit, limit),
            clampNumber(raw[3], fallback[3], -limit, limit)
        ];
    }

    function flowInfluence(curve, side) {
        return clampNumber(flowHandleTimeAmount(curve, side) * 100, 50, 1, 100);
    }

    function flowRawHandleTimeAmount(curve, side) {
        var dx = side === "out" ? Math.abs(curve[0]) : Math.abs(1 - curve[2]);
        return Math.max(0.001, dx);
    }

    function flowHandleTimeAmount(curve, side) {
        return clampNumber(flowRawHandleTimeAmount(curve, side), 0.02, 0.02, 1);
    }

    function flowSlope(curve, side) {
        var denominator = flowHandleTimeAmount(curve, side);
        var numerator = side === "out" ? curve[1] : (1 - curve[3]);
        if (Math.abs(denominator) < 0.0001) {
            if (Math.abs(numerator) < 0.0001) return 0;
            denominator = 0.0001;
        }
        return clampNumber(numerator / denominator, 0, -100000, 100000);
    }

    function keyValueArray(prop, keyIndex) {
        try {
            var value = prop.keyValue(keyIndex);
            if (isArray(value)) return value;
            return [value];
        } catch (e) {
            return [0];
        }
    }

    function keyValuePart(prop, keyIndex, dim) {
        var value = keyValueArray(prop, keyIndex);
        var index = Math.min(dim, value.length - 1);
        var n = parseFloat(value[index]);
        return isNaN(n) ? 0 : n;
    }

    function spatialDistance(prop, fromKey, toKey) {
        var a = keyValueArray(prop, fromKey);
        var b = keyValueArray(prop, toKey);
        var max = Math.max(a.length, b.length);
        var total = 0;
        for (var i = 0; i < max; i++) {
            var av = parseFloat(a[i] || 0);
            var bv = parseFloat(b[i] || 0);
            if (isNaN(av)) av = 0;
            if (isNaN(bv)) bv = 0;
            total += Math.pow(bv - av, 2);
        }
        return Math.sqrt(total);
    }

    function averageVelocity(prop, keyIndex, side, dim) {
        var otherKey = side === "out" ? keyIndex + 1 : keyIndex - 1;
        if (otherKey < 1 || otherKey > prop.numKeys) return 0;
        var startKey = side === "out" ? keyIndex : otherKey;
        var endKey = side === "out" ? otherKey : keyIndex;
        var duration = Math.abs(prop.keyTime(endKey) - prop.keyTime(startKey));
        if (duration <= 0.0001) return 0;
        if (isSpatialProperty(prop)) return spatialDistance(prop, startKey, endKey) / duration;
        return (keyValuePart(prop, endKey, dim) - keyValuePart(prop, startKey, dim)) / duration;
    }

    function flowSpeed(prop, keyIndex, side, curve, dim) {
        var speed = averageVelocity(prop, keyIndex, side, dim) * flowSlope(curve, side);
        if (isSpatialProperty(prop)) speed = Math.abs(speed);
        return clampNumber(speed, 0, -10000, 10000);
    }

    function flowEaseArray(prop, keyIndex, side, curve) {
        var dim = propertyDimension(prop);
        var influence = flowInfluence(curve, side);
        var arr = [];
        for (var i = 0; i < dim; i++) {
            arr.push(new KeyframeEase(flowSpeed(prop, keyIndex, side, curve, i), influence));
        }
        return arr;
    }

    function hasTemporalNeighbor(prop, keyIndex, side) {
        return side === "out" ? keyIndex < prop.numKeys : keyIndex > 1;
    }

    function existingTemporalEaseArray(prop, keyIndex, side, fallbackInfluence) {
        try {
            var existing = side === "in" ? prop.keyInTemporalEase(keyIndex) : prop.keyOutTemporalEase(keyIndex);
            if (existing && existing.length > 0) return existing;
        } catch (e) {}
        return easeArray(prop, 0, fallbackInfluence);
    }

    function targetFlowEaseArray(prop, keyIndex, side, curve, fallbackInfluence) {
        if (!hasTemporalNeighbor(prop, keyIndex, side)) return existingTemporalEaseArray(prop, keyIndex, side, fallbackInfluence);
        return flowEaseArray(prop, keyIndex, side, curve);
    }

    function selectedKeyIndexes(prop) {
        var keys = [];
        try {
            if (prop.selectedKeys && prop.selectedKeys.length > 0) {
                for (var i = 0; i < prop.selectedKeys.length; i++) keys.push(prop.selectedKeys[i]);
            }
        } catch (e) {}
        return sortedKeyIndexes(keys);
    }

    function selectedKeysOrAll(prop) {
        var keys = selectedKeyIndexes(prop);
        if (keys.length === 0) {
            for (var k = 1; k <= prop.numKeys; k++) keys.push(k);
        }
        return sortedKeyIndexes(keys);
    }

    function sortedKeyIndexes(keys) {
        keys = keys || [];
        keys.sort(function (a, b) { return parseInt(a, 10) - parseInt(b, 10); });
        return keys;
    }

    function keyListContains(keys, keyIndex) {
        for (var i = 0; i < keys.length; i++) {
            if (parseInt(keys[i], 10) === keyIndex) return true;
        }
        return false;
    }

    function pushFlowSegment(segments, fromKey, toKey, maxKeys) {
        if (fromKey < 1 || toKey > maxKeys || toKey !== fromKey + 1) return;
        for (var i = 0; i < segments.length; i++) {
            if (segments[i].from === fromKey && segments[i].to === toKey) return;
        }
        segments.push({ from: fromKey, to: toKey });
    }

    function flowCandidateSegments(prop) {
        var selected = selectedKeyIndexes(prop);
        var segments = [];
        if (selected.length >= 2) {
            for (var i = 0; i < selected.length - 1; i++) {
                var first = Math.min(parseInt(selected[i], 10), parseInt(selected[i + 1], 10));
                var last = Math.max(parseInt(selected[i], 10), parseInt(selected[i + 1], 10));
                pushFlowSegment(segments, first, last, prop.numKeys);
            }
        } else if (selected.length === 1) {
            var only = parseInt(selected[0], 10);
            pushFlowSegment(segments, only - 1, only, prop.numKeys);
            pushFlowSegment(segments, only, only + 1, prop.numKeys);
        }
        return { selectedCount: selected.length, segments: segments };
    }

    function applyFlowKey(prop, keyIndex, curve, inInfluence, outInfluence) {
        if (!keyIndex || keyIndex < 1 || keyIndex > prop.numKeys) return false;
        var inType = existingInterpolationType(prop, keyIndex, "in");
        var outType = existingInterpolationType(prop, keyIndex, "out");
        if (hasTemporalNeighbor(prop, keyIndex, "in")) inType = KeyframeInterpolationType.BEZIER;
        if (hasTemporalNeighbor(prop, keyIndex, "out")) outType = KeyframeInterpolationType.BEZIER;
        try { prop.setInterpolationTypeAtKey(keyIndex, inType, outType); } catch (ignoreFlowKeyType) {}
        try { prop.setTemporalAutoBezierAtKey(keyIndex, false); } catch (ignoreFlowKeyAutoBezier) {}
        try { prop.setTemporalContinuousAtKey(keyIndex, false); } catch (ignoreFlowKeyContinuous) {}
        try {
            var inEase = targetFlowEaseArray(prop, keyIndex, "in", curve, inInfluence);
            var outEase = targetFlowEaseArray(prop, keyIndex, "out", curve, outInfluence);
            prop.setTemporalEaseAtKey(keyIndex, inEase, outEase);
            return true;
        } catch (flowKeyErr) {
            return false;
        }
    }

    function easeArrayLooksCustom(easeArrayValue) {
        if (!easeArrayValue || !easeArrayValue.length) return false;
        for (var i = 0; i < easeArrayValue.length; i++) {
            var influence = parseFloat(easeArrayValue[i].influence);
            var speed = parseFloat(easeArrayValue[i].speed);
            if (!isNaN(influence) && Math.abs(influence - 33.333) > 2) return true;
            if (!isNaN(speed) && Math.abs(speed) > 0.01) return true;
        }
        return false;
    }

    function segmentLooksCustom(prop, fromKey, toKey) {
        try {
            if (prop.keyOutInterpolationType(fromKey) !== KeyframeInterpolationType.BEZIER) return false;
            if (prop.keyInInterpolationType(toKey) !== KeyframeInterpolationType.BEZIER) return false;
        } catch (ignoreType) {
            return false;
        }
        try {
            if (easeArrayLooksCustom(prop.keyOutTemporalEase(fromKey))) return true;
            if (easeArrayLooksCustom(prop.keyInTemporalEase(toKey))) return true;
        } catch (ignoreEase) {}
        return false;
    }

    function existingInterpolationType(prop, keyIndex, side) {
        try {
            return side === "in" ? prop.keyInInterpolationType(keyIndex) : prop.keyOutInterpolationType(keyIndex);
        } catch (e) {
            return KeyframeInterpolationType.BEZIER;
        }
    }

    function applyGraphSide(prop, keyIndex, side, graphKey) {
        if (!graphKey) return false;
        var inType = existingInterpolationType(prop, keyIndex, "in");
        var outType = existingInterpolationType(prop, keyIndex, "out");
        if (side === "in" && typeof graphKey.inType !== "undefined") inType = graphKey.inType;
        if (side === "out" && typeof graphKey.outType !== "undefined") outType = graphKey.outType;
        try { prop.setInterpolationTypeAtKey(keyIndex, inType, outType); } catch (ignoreInterp) {}
        try { prop.setTemporalAutoBezierAtKey(keyIndex, false); } catch (ignoreAutoBezier) {}
        try { prop.setTemporalContinuousAtKey(keyIndex, false); } catch (ignoreContinuous) {}
        var inInfluence = graphKey.inEase && graphKey.inEase.length ? graphKey.inEase[0].influence : 33.333;
        var outInfluence = graphKey.outEase && graphKey.outEase.length ? graphKey.outEase[0].influence : 33.333;
        var inEase = side === "in" ? restoreEaseArray(graphKey.inEase, prop) : existingTemporalEaseArray(prop, keyIndex, "in", inInfluence);
        var outEase = side === "out" ? restoreEaseArray(graphKey.outEase, prop) : existingTemporalEaseArray(prop, keyIndex, "out", outInfluence);
        if (!inEase.length || !outEase.length) return false;
        prop.setTemporalEaseAtKey(keyIndex, inEase, outEase);
        return true;
    }

    function applyGraphBothSides(prop, keyIndex, graphKey) {
        var changed = false;
        try { if (applyGraphSide(prop, keyIndex, "in", graphKey)) changed = true; } catch (ignoreIn) {}
        try { if (applyGraphSide(prop, keyIndex, "out", graphKey)) changed = true; } catch (ignoreOut) {}
        return changed;
    }

    function applyFlowSegment(prop, fromKey, toKey, curve, inInfluence, outInfluence) {
        if (!hasTemporalNeighbor(prop, fromKey, "out") || !hasTemporalNeighbor(prop, toKey, "in")) return false;
        var fromInType = existingInterpolationType(prop, fromKey, "in");
        var toOutType = existingInterpolationType(prop, toKey, "out");
        var fromInEase = existingTemporalEaseArray(prop, fromKey, "in", inInfluence);
        var toOutEase = existingTemporalEaseArray(prop, toKey, "out", outInfluence);
        try { prop.setInterpolationTypeAtKey(fromKey, fromInType, KeyframeInterpolationType.BEZIER); } catch (ignoreFromType) {}
        try { prop.setInterpolationTypeAtKey(toKey, KeyframeInterpolationType.BEZIER, toOutType); } catch (ignoreToType) {}
        try { prop.setTemporalAutoBezierAtKey(fromKey, false); } catch (ignoreFromAutoBezier) {}
        try { prop.setTemporalAutoBezierAtKey(toKey, false); } catch (ignoreToAutoBezier) {}
        try { prop.setTemporalContinuousAtKey(fromKey, false); } catch (ignoreFromContinuous) {}
        try { prop.setTemporalContinuousAtKey(toKey, false); } catch (ignoreToContinuous) {}
        try {
            var fromOutEase = targetFlowEaseArray(prop, fromKey, "out", curve, outInfluence);
            var toInEase = targetFlowEaseArray(prop, toKey, "in", curve, inInfluence);
            prop.setTemporalEaseAtKey(fromKey, fromInEase, fromOutEase);
            prop.setTemporalEaseAtKey(toKey, toInEase, toOutEase);
            return true;
        } catch (flowEaseErr) {
            try {
                var fallbackFromOut = easeArray(prop, 0, outInfluence);
                var fallbackToIn = easeArray(prop, 0, inInfluence);
                prop.setTemporalEaseAtKey(fromKey, fromInEase, fallbackFromOut);
                prop.setTemporalEaseAtKey(toKey, fallbackToIn, toOutEase);
                return true;
            } catch (fallbackErr) {
                return false;
            }
        }
    }

    function copyGraph() {
        var comp = activeComp();
        var props = selectedEaseProperties(comp);
        if (props.length === 0) throw new Error("Select graph keyframes first.");
        var target = selectedEaseTarget(props);
        var prop = target.prop;
        var keys = sortedKeyIndexes(target.keys);
        if (!keys.length) throw new Error("Select graph keyframes first.");
        var firstTime = prop.keyTime(keys[0]);
        var lastTime = prop.keyTime(keys[keys.length - 1]);
        var duration = Math.abs(lastTime - firstTime);
        var graph = { keys: [] };
        for (var i = 0; i < keys.length; i++) {
            graph.keys.push(captureKeyGraphData(prop, keys[i], firstTime, duration));
        }
        var preview = flowPreviewSegment(prop, keys);
        if (preview) {
            try {
                graph.flowValue = graphFlowValueFromSegment(prop, preview.from, preview.to);
            } catch (ignoreFlowPreview) {}
        }
        NS._copiedGraph = graph;
        saveObjectFile(COPIED_GRAPH_FILE, graph);
        return ok("Copied graph from " + keys.length + " keyframe(s).", graph.flowValue ? {
            name: "Copied Graph",
            value: graph.flowValue,
            fromKey: preview.from,
            toKey: preview.to
        } : null);
    }

    function sourceSegmentIndex(graph, targetSegment, targetSegmentCount) {
        var sourceSegments = Math.max(1, graph.keys.length - 1);
        if (targetSegmentCount <= 0) return 0;
        return Math.min(sourceSegments - 1, Math.floor((targetSegment * sourceSegments) / targetSegmentCount));
    }

    function graphSegmentVelocity(prop, fromKey, toKey, dim) {
        var duration = Math.abs(prop.keyTime(toKey) - prop.keyTime(fromKey));
        if (duration <= 0.0001) return 0;
        if (isSpatialProperty(prop)) return spatialDistance(prop, fromKey, toKey) / duration;
        return (keyValuePart(prop, toKey, dim) - keyValuePart(prop, fromKey, dim)) / duration;
    }

    function firstEaseItem(easeArrayValue) {
        if (easeArrayValue && easeArrayValue.length) return easeArrayValue[0];
        return { speed: 0, influence: 33.333 };
    }

    function easeItemAt(easeArrayValue, dim) {
        if (easeArrayValue && easeArrayValue.length) return easeArrayValue[Math.min(dim, easeArrayValue.length - 1)];
        return firstEaseItem(easeArrayValue);
    }

    function strongestFlowDimension(prop, fromKey, toKey) {
        if (isSpatialProperty(prop)) return 0;
        var dimCount = propertyDimension(prop);
        var bestDim = 0;
        var bestVelocity = -1;
        for (var dim = 0; dim < dimCount; dim++) {
            var velocity = Math.abs(graphSegmentVelocity(prop, fromKey, toKey, dim));
            if (velocity > bestVelocity) {
                bestVelocity = velocity;
                bestDim = dim;
            }
        }
        return bestDim;
    }

    function graphFlowValueFromSegment(prop, fromKey, toKey) {
        var limit = 1000000;
        var dim = strongestFlowDimension(prop, fromKey, toKey);
        var outEase = easeItemAt(prop.keyOutTemporalEase(fromKey), dim);
        var inEase = easeItemAt(prop.keyInTemporalEase(toKey), dim);
        var outInfluence = clampNumber(outEase.influence, 33.333, 1, 100);
        var inInfluence = clampNumber(inEase.influence, 33.333, 1, 100);
        var x1 = clampNumber(outInfluence / 100, 0.333, 0.001, 1);
        var x2 = 1 - clampNumber(inInfluence / 100, 0.333, 0.001, 1);
        var velocity = Math.abs(graphSegmentVelocity(prop, fromKey, toKey, dim));
        if (Math.abs(velocity) <= 0.0001) return [x1, 0, x2, 1];
        var outSlope = clampNumber(outEase.speed / velocity, 0, -limit, limit);
        var inSlope = clampNumber(inEase.speed / velocity, 0, -limit, limit);
        var y1 = clampNumber(x1 * outSlope, 0, -limit, limit);
        var y2 = clampNumber(1 - ((1 - x2) * inSlope), 1, -limit, limit);
        return [x1, y1, x2, y2];
    }

    function selectedEaseTarget(props) {
        for (var i = 0; i < props.length; i++) {
            var keys = selectedKeyIndexes(props[i]);
            if (keys.length > 0) return { prop: props[i], keys: keys };
        }
        return { prop: props[0], keys: selectedKeysOrAll(props[0]) };
    }

    function flowPreviewSegment(prop, keys) {
        if (!keys || !keys.length) return null;
        var target = flowCandidateSegments(prop);
        if (target.segments.length) return target.segments[0];
        if (keys.length >= 2) return { from: keys[0], to: keys[1] };
        var only = parseInt(keys[0], 10);
        if (only < prop.numKeys) return { from: only, to: only + 1 };
        if (only > 1) return { from: only - 1, to: only };
        return null;
    }

    function pasteGraph() {
        var comp = activeComp();
        var graph = NS._copiedGraph || loadObjectFile(COPIED_GRAPH_FILE, null);
        if (!graph || !graph.keys || !graph.keys.length) throw new Error("Press Copy Graph first.");
        var props = selectedEaseProperties(comp);
        if (props.length === 0) throw new Error("Select target keyframes first.");
        var applied = 0;
        app.beginUndoGroup("Paste Graph");
        try {
            for (var p = 0; p < props.length; p++) {
                var prop = props[p];
                var keys = sortedKeyIndexes(selectedKeysOrAll(prop));
                if (!keys.length) continue;
                if (keys.length === 1 || graph.keys.length === 1) {
                    for (var single = 0; single < keys.length; single++) {
                        if (applyGraphBothSides(prop, keys[single], graph.keys[Math.min(single, graph.keys.length - 1)])) applied++;
                    }
                    continue;
                }
                var targetSegments = keys.length - 1;
                for (var s = 0; s < targetSegments; s++) {
                    var src = sourceSegmentIndex(graph, s, targetSegments);
                    try { if (applyGraphSide(prop, keys[s], "out", graph.keys[src])) applied++; } catch (ignoreOutSide) {}
                    try { if (applyGraphSide(prop, keys[s + 1], "in", graph.keys[src + 1])) applied++; } catch (ignoreInSide) {}
                }
            }
        } finally {
            app.endUndoGroup();
        }
        if (applied === 0) throw new Error("No graph data could be pasted.");
        return ok("Pasted graph to " + applied + " keyframe side(s).");
    }

    function applyFlowEase(payload) {
        payload = payload || {};
        var comp = activeComp();
        var props = selectedEaseProperties(comp);
        if (props.length === 0) throw new Error("Select keyframes or a layer with keyframes first.");
        var name = String(payload.name || "Flow Graph");
        var curve = flowCurveFromPayload(payload);
        var inInfluence = flowInfluence(curve, "in");
        var outInfluence = flowInfluence(curve, "out");
        var applied = 0;
        app.beginUndoGroup("Flow Graph Ease");
        try {
            for (var p = 0; p < props.length; p++) {
                var prop = props[p];
                var target = flowCandidateSegments(prop);
                if (target.segments.length > 0) {
                    for (var s = 0; s < target.segments.length; s++) {
                        try {
                            if (applyFlowSegment(prop, target.segments[s].from, target.segments[s].to, curve, inInfluence, outInfluence)) applied++;
                        } catch (ignoreSegment) {}
                    }
                    continue;
                }
                var keys = selectedKeyIndexes(prop);
                for (var i = 0; i < keys.length; i++) {
                    try {
                        if (applyFlowKey(prop, parseInt(keys[i], 10), curve, inInfluence, outInfluence)) applied++;
                    } catch (ignoreKey) {}
                }
            }
        } finally {
            app.endUndoGroup();
        }
        if (applied === 0) throw new Error("Select the keyframes you want to ease first.");
        return ok("Applied " + name + " to " + applied + " selected keyframe segment(s).");
    }

    function openNamedUrl(name) {
        var url = "";
        if (name === "telegram") url = "https://t.me/wizardftbl";
        else if (name === "donate") url = "https://paypal.me/wizardftbl?locale.x=en_US&country.x=SA";
        else if (name === "iftiano") url = "https://www.tiktok.com/@iftiano.ae";
        else if (name === "wizard") url = "https://www.tiktok.com/@wizardftb1";
        else if (name === "discordWizard") url = "https://discord.com/users/wizardftbl";
        else if (name === "wizardTelegram") url = "https://t.me/Wizardftbl";
        else if (name === "help") url = "https://drive.google.com/file/d/12a-c09lL4vcRc2E0GgFbeSln9w51JGNz/view?usp=sharing";
        else if (name === "topaz") url = "https://t.me/TopazClip";
        else if (name === "wizardTikTok") url = "https://www.tiktok.com/@wizardftb1";
        else if (name === "website") url = "https://wizardftbl.com";
        else if (name === "discord12sasd") url = "https://discord.com/users/12sasd";
        else if (name === "ffmpegGuide") url = "https://youtu.be/KBnyOH1o5Ms?si=24wKCqGXjYPol6ra";
        if (!url) throw new Error("Unknown link.");
        openURL(url);
        return ok("Link opened.");
    }

    function dispatch(id, payload) {
        if (id === "quickReverse") return quickReverse(payload);
        if (id === "getQuickReversePresets") return getQuickReversePresets();
        if (id === "addQuickReversePreset") return addQuickReversePreset();
        if (id === "removeQuickReversePreset") return removeQuickReversePreset(payload);
        if (id === "precompSelected") return precompSelected();
        if (id === "precompAll") return precompAll();
        if (id === "motionTilesPreset") return motionTilesPreset(payload);
        if (id === "textAnimation") return textAnimation(payload);
        if (id === "inspectTextAnimationTextLayers") return inspectTextAnimationTextLayers(payload);
        if (id === "importTextAnimationComp") return importTextAnimationComp(payload);
        if (id === "getGlowSelectionState") return getGlowSelectionState();
        if (id === "motionBlur") return motionBlur();
        if (id === "addNull") return addNullLayer(payload);
        if (id === "addAdjustment") return addAdjustmentLayer(payload);
        if (id === "addCamera") return addCameraLayer();
        if (id === "addSolid") return addSolidLayer(payload);
        if (id === "sequenceLayers") return sequenceLayers();
        if (id === "getTextLayers") return getTextLayers();
        if (id === "replaceTextLayers") return replaceTextLayers(payload);
        if (id === "fixLag") return fixLag();
        if (id === "quickRender444") return quickRender("Apple ProRes 444");
        if (id === "quickRender4444") return quickRender("Apple ProRes 4444");
        if (id === "sceneEditDetection") return sceneEditDetection();
        if (id === "renderFrame") return renderCurrentFrame(payload);
        if (id === "organizeFiles") return organizeFiles();
        if (id === "deleteUnusedComps") return deleteUnusedComps();
        if (id === "deleteUnusedMedia") return deleteUnusedMedia();
        if (id === "copyProjectItems") return copyProjectItems();
        if (id === "pasteProjectItems") return pasteProjectItems();
        if (id === "alignToMarkers") return alignToMarkers();
        if (id === "copyEffects") return copyEffects();
        if (id === "copySelectedEffects") return copySelectedEffects();
        if (id === "removeEffects") return removeEffects();
        if (id === "getLayerSelectionState") return getLayerSelectionState();
        if (id === "getInstalledEffects") return getInstalledEffects();
        if (id === "getFxControlItems") return getFxControlItems(payload);
        if (id === "applyInstalledEffect") return applyInstalledEffect(payload);
        if (id === "applyFxControlItem") return applyFxControlItem(payload);
        if (id === "pasteEffects") return pasteEffects();
        if (id === "pasteSelectedEffects") return pasteSelectedEffects();
        if (id.indexOf("align:") === 0) return alignLayers(id.split(":")[1]);
        if (id.indexOf("fit:") === 0) return fitLayers(id.split(":")[1]);
        if (id === "quickSplit") return quickSplit();
        if (id === "alignStart") return moveLayerEdge("start");
        if (id === "alignEnd") return moveLayerEdge("end");
        if (id === "getCompSettings") return getCompSettings();
        if (id === "applyCompSettings") return applyCompSettings(payload);
        if (id === "getFavoriteEffects") return getFavoriteEffects();
        if (id === "addFavoriteEffects") return addFavoriteEffects();
        if (id === "renameFavoriteEffect") return renameFavoriteEffect(payload);
        if (id === "removeFavoriteEffects") return removeFavoriteEffects(payload);
        if (id === "applyFavoriteEffects") return applyFavoriteEffects(payload);
        if (id === "lockKeyframes") return lockKeyframesToInPoint();
        if (id === "lockKeyframesIn") return lockKeyframesToInPoint();
        if (id === "lockKeyframesOut") return lockKeyframesToOutPoint();
        if (id === "stretchKeyframesToLayer") return stretchSelectedKeyframesToLayer();
        if (id === "getFavoriteVisuals") return getFavoriteVisuals();
        if (id === "addFavoriteVisuals") return addFavoriteVisuals();
        if (id === "renameFavoriteVisual") return renameFavoriteVisual(payload);
        if (id === "removeFavoriteVisuals") return removeFavoriteVisuals(payload);
        if (id === "importFavoriteVisuals") return importFavoriteVisuals(payload);
        if (id === "getAutoSubtitleSource") return getAutoSubtitleSource();
        if (id === "importAutoSubtitleSource") return importAutoSubtitleSource();
        if (id === "importSongDetectionSource") return importSongDetectionSource();
        if (id === "applyAutoSubtitles") return applyAutoSubtitles(payload);
        if (id === "getVocalRemoverSource") return getVocalRemoverSource();
        if (id === "importVocalRemoverResult") return importVocalRemoverResult(payload);
        if (id === "getInterpolateSource") return getInterpolateSource();
        if (id === "importInterpolatedResult") return importInterpolatedResult(payload);
        if (id === "importSfxSound") return importSfxSound(payload);
        if (id === "srtCaptions") return fail("Use the Auto Subtitles panel button.");
        if (id === "prepareBgRemoveInput") return prepareBgRemoveInput(payload);
        if (id === "importBgRemoveResult") return importBgRemoveResult(payload);
        if (id === "bgRemove") return fail("Use the Auto BG Remover panel button.");
        if (id === "duplicate") return duplicateLayers();
        if (id === "resetTransform") return resetTransform();
        if (id === "resetAnchor") return resetAnchor();
        if (id === "autoBeatGenerate") return autoBeatGenerate(payload);
        if (id === "autoBeatClear") return autoBeatClear(payload);
        if (id === "searchMusic") return searchMusic(payload);
        if (id === "openFolderPath") return openFolderPath(payload);
        if (id === "copyGraph") return copyGraph();
        if (id === "pasteGraph") return pasteGraph();
        if (id === "applyFlowEase") return applyFlowEase(payload);
        if (id.indexOf("openUrl:") === 0) return openNamedUrl(id.split(":")[1]);
        if (id === "quitAE") {
            app.quit();
            return ok("After Effects quit requested.");
        }
        return fail("Unknown command: " + id);
    }

    NS.runCommand = function (id, payloadText) {
        var payload = parsePayload(payloadText);
        try {
            return send(dispatch(id, payload));
        } catch (e) {
            return send(fail(e && e.message ? e.message : e.toString()));
        }
    };
})(WFE);
