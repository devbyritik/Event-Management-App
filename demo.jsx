// --- 1. Import necessary hooks and Firebase services ---
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useAuth } from '../../context/Authcontext'; // Import useAuth
import { db } from '../../firebaseConfig'; // Import db instance

// --- MOCK DATA FOR OTHER SECTIONS (can be replaced later) ---
const registeredEvents = [
  { id: '1', title: 'Tech Talk: AI', date: 'Oct 25', time: '2:00 PM' },
  { id: '2', title: 'Workshop: React Native', date: 'Oct 26', time: '11:00 AM' },
];
const announcements = [
  { id: '1', title: 'Keynote speaker announced!', timestamp: '2h ago' },
  { id: '2', title: 'RoboWars registrations closing soon.', timestamp: '8h ago' },
];

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.8;
const SMALL_CARD_WIDTH = width * 0.4;

export default function HomeScreen() {
  // --- 2. Get user data from context and set up state for events ---
  const { user } = useAuth(); // Get the logged-in user
  const [featuredEvents, setFeaturedEvents] = useState([]); // State for featured events
  const [loading, setLoading] = useState(true); // Loading state for events

  // --- 3. useEffect to fetch featured events from Firestore ---
  useEffect(() => {
    // Query to get documents from the "events" collection...
    // ...where "isFeatured" is true...
    // ...and limit the result to 5 documents.
    const eventsQuery = query(
      collection(db, "events"), 
      where("isFeatured", "==", true), 
      limit(5)
    );

    // Use onSnapshot for real-time updates
    const unsubscribe = onSnapshot(eventsQuery, (snapshot) => {
      const eventsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setFeaturedEvents(eventsData);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching featured events: ", error);
      setLoading(false);
    });

    // Cleanup the listener when the component unmounts
    return () => unsubscribe();
  }, []); // Empty dependency array means this runs once on mount


  // --- Render Functions for FlatLists ---
  const renderFeaturedEvent = ({ item }) => (
    <View style={styles.featuredCard}>
      {/* The field names (image, title, tagline) must match your Firestore document */}
      <Image source={{ uri: item.image }} style={styles.featuredCardImage} />
      <View style={styles.featuredCardOverlay} />
      <Text style={styles.featuredCardTitle}>{item.title}</Text>
      <Text style={styles.featuredCardTagline}>{item.tagline}</Text>
    </View>
  );

  const renderRegisteredEvent = ({ item }) => (
    <View style={styles.registeredCard}>
      <Text style={styles.registeredCardTitle}>{item.title}</Text>
      <Text style={styles.registeredCardDate}>{item.date} at {item.time}</Text>
    </View>
  );

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* --- Header --- */}
      <View style={styles.header}>
        <View>
          {/* --- 4. Use the user's name from the context --- */}
          <Text style={styles.greeting}>Hi, {user?.fullName || 'Guest'}! 👋</Text>
          <Text style={styles.subGreeting}>Ready for a day of tech?</Text>
        </View>
        <View style={styles.headerIcons}>
          <TouchableOpacity style={styles.iconButton}>
            <Ionicons name="search-outline" size={24} color="#333" />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconButton}>
            <Ionicons name="notifications-outline" size={24} color="#333" />
          </TouchableOpacity>
        </View>
      </View>

      {/* --- Featured Events --- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Featured Events</Text>
        {/* --- 5. Show a loading indicator while fetching events --- */}
        {loading ? (
          <ActivityIndicator size="large" color="#5a33a3" style={{ height: 200 }}/>
        ) : (
          <FlatList
            data={featuredEvents}
            renderItem={renderFeaturedEvent}
            keyExtractor={item => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={CARD_WIDTH + 20}
            decelerationRate="fast"
            contentContainerStyle={{ paddingHorizontal: 20 }}
          />
        )}
      </View>

      {/* ... The rest of your JSX remains the same ... */}
      
      {/* --- Quick Actions --- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <View style={styles.quickActionsContainer}>
          <Link href="/(tabs)/events" asChild>
            <TouchableOpacity style={styles.quickActionButton}>
              <Ionicons name="list-outline" size={22} color="#f4511e" />
              <Text style={styles.quickActionButtonText}>Browse Events</Text>
            </TouchableOpacity>
          </Link>
           <Link href="/createTeam"  asChild>
          <TouchableOpacity style={styles.quickActionButton}>
            <Ionicons name="people-outline" size={22} color="#3498db" />
            <Text style={styles.quickActionButtonText}>Create Team</Text>
          </TouchableOpacity>
        </Link>
        <Link href="/myCertificates"  asChild>
          <TouchableOpacity style={styles.quickActionButton}>
            <Ionicons name="ribbon-outline" size={22} color="#2ecc71" />
            <Text style={styles.quickActionButtonText}>My Certificates</Text>
          </TouchableOpacity>
          </Link>
        </View>
      </View>

      {/* --- My Registered Events --- */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>My Registered Events</Text>
        <FlatList
          data={registeredEvents}
          renderItem={renderRegisteredEvent}
          keyExtractor={item => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20 }}
        />
      </View>

      {/* --- Announcements --- */}
      <View style={[styles.section, { marginBottom: 40 }]}>
        <Text style={styles.sectionTitle}>Announcements</Text>
        <View style={styles.announcementsContainer}>
          {announcements.map((item) => (
            <View key={item.id} style={styles.announcementItem}>
              <Ionicons name="megaphone-outline" size={20} color="#555" style={{ marginRight: 10 }} />
              <View>
                <Text style={styles.announcementTitle}>{item.title}</Text>
                <Text style={styles.announcementTime}>{item.timestamp}</Text>
              </View>
            </View>
          ))}
        </View>
      </View>

    </ScrollView>
  );
}

// Styles remain the same
const styles = StyleSheet.create({
  // --- All your existing styles go here ---
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 50,
    paddingBottom: 20,
  },
  greeting: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
  },
  subGreeting: {
    fontSize: 16,
    color: 'gray',
  },
  headerIcons: {
    flexDirection: 'row',
  },
  iconButton: {
    marginLeft: 15,
  },
  section: {
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 20,
    marginBottom: 15,
  },
  // Featured Card Styles
  featuredCard: {
    width: CARD_WIDTH,
    height: 200,
    borderRadius: 16,
    marginRight: 20,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  featuredCardImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  featuredCardOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  featuredCardTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: 'white',
    marginLeft: 15,
  },
  featuredCardTagline: {
    fontSize: 14,
    color: 'white',
    marginLeft: 15,
    marginBottom: 15,
  },
  // Quick Actions Styles
  quickActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
  },
  quickActionButton: {
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 12,
    alignItems: 'center',
    flex: 1,
    marginHorizontal: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  quickActionButtonText: {
    marginTop: 8,
    fontWeight: '600',
    color: '#555',
  },
  // Registered Card Styles
  registeredCard: {
    width: SMALL_CARD_WIDTH,
    backgroundColor: 'white',
    padding: 15,
    borderRadius: 12,
    marginRight: 15,
    marginBottom: 15,
    marginTop: 15,
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  registeredCardTitle: {
    fontWeight: 'bold',
    fontSize: 14,
    color: '#333',
  },
  registeredCardDate: {
    fontSize: 12,
    color: 'gray',
    marginTop: 5,
  },
  // Announcements Styles
  announcementsContainer: {
    backgroundColor: 'white',
    borderRadius: 12,
    marginHorizontal: 20,
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  announcementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  announcementTitle: {
    flex: 1,
    color: '#333',
  },
  announcementTime: {
    fontSize: 12,
    color: 'gray',
    marginTop: 2,
  },
});