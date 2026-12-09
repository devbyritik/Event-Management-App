// app/organize-event.js

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform,  ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
// Zaroori imports
// Hum ab sirf zaroori cheezein hi import karenge
// import { launchImageLibraryAsync, MediaType } from 'expo-image-picker';
import * as ImagePicker from 'expo-image-picker';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';

import { useAuth } from '../context/Authcontext';
import { db, storage } from '../firebaseConfig'; // storage ko import karein
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

const OrganizeEventScreen = () => {
    const { user } = useAuth();
    const router = useRouter();

    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [location, setLocation] = useState('');
    // ... Add other state variables for your form fields as needed

    const [image, setImage] = useState(null); // To store image URI
    const [uploading, setUploading] = useState(false);
    const [tagline, setTagline] = useState('');
    const [fee, setFee] = useState('');
    const [type, setType] = useState('Individual'); // Default value
    const [maxParticipants, setMaxParticipants] = useState('');
    const [startDate, setStartDate] = useState(new Date());
    const [endDate, setEndDate] = useState(new Date());
    
    // Date picker ke liye extra state
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [datePickerFor, setDatePickerFor] = useState('start');

    // Function to pick an image from the user's phone
    const handleImagePick = async () => {
        let result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ImagePicker.MediaTypeOptions.Images,
            allowsEditing: true,
            // aspect: [16, 9],
            quality: 0.7,
        });

        if (!result.canceled) {
            setImage(result.assets[0].uri);
        }
    };
     const showMode = async (currentMode, forDate) => {
        try {
            const { action, year, month, day } = await DateTimePickerAndroid.open({
                value: forDate === 'start' ? startDate : endDate,
                onChange: (event, selectedDate) => {
                    // This internal onChange is part of the new API
                    if (event.type === 'set' && selectedDate) {
                        if (forDate === 'start') {
                            setStartDate(selectedDate);
                        } else {
                            setEndDate(selectedDate);
                        }
                    }
                },
                mode: currentMode,
                is24Hour: false,
            });
        } catch ({ code, message }) {
            console.warn('Cannot open date picker', message);
        }
    };

    // Main function to save the event
    const handleSaveEvent = async () => {
        if (!title || !description || !image) {
            Alert.alert("Error", "Please fill all fields and select an image.");
            return;
        }
        setUploading(true);
        
        try {
            // Step 1: Upload Image to Firebase Storage
            const response = await fetch(image);
            const blob = await response.blob();
            const filename = `events/${Date.now()}-${user.uid}`;
            const storageRef = ref(storage, filename);
            await uploadBytes(storageRef, blob);
            const downloadURL = await getDownloadURL(storageRef);

            // Step 2: Determine status based on user role (AUTO-APPROVAL LOGIC)
            let eventStatus = 'pending'; // Default status for normal users
            if (user?.role === 'admin') {
                eventStatus = 'approved'; // Auto-approve for admins!
            }

            // Step 3: Save event data to Firestore
            await addDoc(collection(db, "events"), {
                title: title,
                description: description,
                location: location,
                image: downloadURL,
                organizerId: user.uid,
                organizerName: user.fullName,
                status: eventStatus,
                createdAt: serverTimestamp(),
                tagline: tagline,
            fee: Number(fee), // String ko number mein convert karein
            type: type,
            maxParticipants: maxParticipants,
            startDate: startDate, // Date object ko seedha save karein
            endDate: endDate,
            isFeatured: false,
            });
            
            setUploading(false);
            Alert.alert("Success!", "Your event has been submitted.");
            router.back();

        } catch (error) {
            console.error("Error saving event: ", error);
            Alert.alert("Error", "Could not save event. Please try again.");
            setUploading(false);
        }
    };

    return (
        <SafeAreaView style={styles.container}>
            <ScrollView contentContainerStyle={styles.scrollContainer}>
                <Text style={styles.title}>Organize a New Event</Text>
                
                <TouchableOpacity style={styles.imagePicker} onPress={handleImagePick}>
                    {image ? (
                        <Image source={{ uri: image }} style={styles.imagePreview} />
                    ) : (
                        <View style={styles.imagePlaceholder}>
                            <Ionicons name="camera-outline" size={40} color="gray" />
                            <Text style={styles.placeholderText}>Select Event Poster</Text>
                        </View>
                    )}
                </TouchableOpacity>

                <TextInput style={styles.input} placeholder="Event Title" value={title} onChangeText={setTitle} />
                <TextInput style={styles.input} placeholder="Description" multiline value={description} onChangeText={setDescription} />
                <TextInput style={styles.input} placeholder="Location" value={location} onChangeText={setLocation} />
                <TextInput style={styles.input} placeholder="Tagline (e.g., The ultimate coding showdown!)" value={tagline} onChangeText={setTagline} />

<TextInput style={styles.input} placeholder="Fee (e.g., 500 or 0 for Free)" keyboardType="numeric" value={fee} onChangeText={setFee} />

<TextInput style={styles.input} placeholder="Max Participants (e.g., 40)" keyboardType="numeric" value={maxParticipants} onChangeText={setMaxParticipants} />

{/* Event Type ke liye Buttons */}
<Text style={styles.label}>Event Type</Text>
<View style={styles.typeContainer}>
    <TouchableOpacity
        style={[styles.typeButton, type === 'Individual' && styles.typeButtonActive]}
        onPress={() => setType('Individual')}
    >
        <Text style={[styles.typeButtonText, type === 'Individual' && styles.typeButtonTextActive]}>Individual</Text>
    </TouchableOpacity>
    <TouchableOpacity
        style={[styles.typeButton, type === 'Team' && styles.typeButtonActive]}
        onPress={() => setType('Team')}
    >
        <Text style={[styles.typeButtonText, type === 'Team' && styles.typeButtonTextActive]}>Team</Text>
    </TouchableOpacity>
</View>

{/* --- FIX #3: DATE PICKER BUTTONS KO UPDATE KAREIN --- */}
                <Text style={styles.label}>Start Date & Time</Text>
                <TouchableOpacity style={styles.input} onPress={() => showMode('datetime', 'start')}>
                    <Text>{startDate.toLocaleString()}</Text>
                </TouchableOpacity>

                <Text style={styles.label}>End Date & Time</Text>
                <TouchableOpacity style={styles.input} onPress={() => showMode('datetime', 'end')}>
                    <Text>{endDate.toLocaleString()}</Text>
                </TouchableOpacity>



                <TouchableOpacity style={styles.saveButton} onPress={handleSaveEvent} disabled={uploading}>
                    {uploading ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.saveButtonText}>Submit Event</Text>
                    )}
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
};

// ... Add styles for this new screen
const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#FAFAF9' },
    scrollContainer: { padding: 20 },
    title: { fontSize: 28, fontWeight: 'bold', color: '#18181B', marginBottom: 20, textAlign: 'center' },
    input: { backgroundColor: 'white', padding: 15, borderRadius: 10, fontSize: 16, marginBottom: 15, borderWidth: 1, borderColor: '#ddd' },
    imagePicker: { height: 200, width: '100%', backgroundColor: '#eee', justifyContent: 'center', alignItems: 'center', borderRadius: 10, marginBottom: 20, overflow: 'hidden' },
    imagePreview: { height: '100%', width: '100%' },
    imagePlaceholder: { alignItems: 'center' },
    placeholderText: {
        marginTop: 8,
        color: 'gray',
        textAlign: 'center',
        width: 150,
        // backgroundColor: '#a74444ff',
    },
    saveButton: { backgroundColor: '#18181B', padding: 18, borderRadius: 12, alignItems: 'center', marginTop: 10 },
    saveButtonText: { color: 'white', fontSize: 18, fontWeight: 'bold' },
     label: {
        fontSize: 16,
        color: 'gray',
        marginBottom: 8,
        marginLeft: 5,
    },
    typeContainer: {
        flexDirection: 'row',
        marginBottom: 15,
    },
    typeButton: {
        flex: 1,
        paddingVertical: 12,
        borderWidth: 1,
        borderColor: '#ddd',
        borderRadius: 10,
        alignItems: 'center',
        marginHorizontal: 5,
        backgroundColor: '#fff',
    },
    typeButtonActive: {
        backgroundColor: '#18181B',
        borderColor: '#18181B',
    },
    typeButtonText: {
        color: '#333',
        fontWeight: '600',
    },
    typeButtonTextActive: {
        color: '#fff',
    },
});

export default OrganizeEventScreen;