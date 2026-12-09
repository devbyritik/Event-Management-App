// --- 1. Import necessary hooks and Firebase services ---
import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { db } from '../../firebaseConfig';
import { SafeAreaView } from 'react-native-safe-area-context';
const FILTERS = ['All', 'Individual', 'Team', 'Paid', 'Free'];

export default function EventsScreen() {
  // --- 2. Set up state for events, loading, and filters ---
  const [allEvents, setAllEvents] = useState([]); // Will hold events from Firestore
  const [loading, setLoading] = useState(true); // To show a spinner while fetching
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  // --- 3. useEffect to fetch events from Firestore in real-time ---
  useEffect(() => {
    const eventsQuery = query(
        collection(db, "events"),
        where("status", "==", "approved") // Sirf approved events maango
    );

    // onSnapshot creates a real-time listener
    const unsubscribe = onSnapshot(eventsQuery, (snapshot) => {
      const eventsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setAllEvents(eventsData);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching events: ", error);
      setLoading(false);
    });

    // Cleanup listener on component unmount
    return () => unsubscribe();
  }, []);

  // --- The filter and search logic now works on the state variable ---
  // Replace your existing `filteredEvents` variable with this code
const filteredEvents = allEvents.filter(event => {
    // Filter logic
    const matchesFilter = (() => {
        if (activeFilter === 'All') return true;
        // Show events with fee > 0 when 'Paid' is selected
        if (activeFilter === 'Paid') return event.fee > 0;
        // Show events with fee === 0 when 'Free' is selected
        if (activeFilter === 'Free') return event.fee === 0;
        // Handle Individual/Team filter
        return event.type === activeFilter;
    })();

    // Search logic remains the same (using 'title' from our previous fix)
    const matchesSearch = (event.title || '').toLowerCase().includes(searchQuery.toLowerCase());
    
    return matchesFilter && matchesSearch;
});

  // --- renderEventCard function remains the same ---
  const renderEventCard = ({ item }) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{item.title}</Text>
        <Text style={styles.cardDate}>{item.date}</Text>
      </View>
      <View style={styles.cardTags}>
        <View style={[styles.tag, { backgroundColor: item.type === 'Team' ? '#e91e63' : '#2196f3' }]}>
          <Ionicons name={item.type === 'Team' ? 'people-outline' : 'person-outline'} size={14} color="white" />
          <Text style={styles.tagText}>{item.type}</Text>
        </View>
        <View style={[styles.tag, { backgroundColor: item.fee > 0 ? '#ff9800' : '#4caf50' }]}>
            <Ionicons name={item.fee > 0 ? 'wallet-outline' : 'leaf-outline'} size={14} color="white" />
            <Text style={styles.tagText}>{item.fee > 0 ? 'Paid' : 'Free'}</Text>
        </View>
      </View>
      <Text style={styles.cardDescription}>{item.description}</Text>
        <Link href={`/event/${item.id}`} asChild>
        <TouchableOpacity style={styles.detailsButton}>
          <Text style={styles.detailsButtonText}>View Details</Text>
        </TouchableOpacity>
      </Link>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* --- Search and Filter UI remains the same --- */}
      <View style={styles.searchContainer}>
        <Ionicons name="search-outline" size={20} color="gray" style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search for events..."
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
      </View>
      
      <View style={styles.filterContainer}>
        {FILTERS.map(filter => (
          <TouchableOpacity
            key={filter}
            style={[styles.filterButton, activeFilter === filter && styles.activeFilterButton]}
            onPress={() => setActiveFilter(filter)}
          >
            <Text style={[styles.filterButtonText, activeFilter === filter && styles.activeFilterButtonText]}>
              {filter}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* --- 4. Conditionally render based on loading and data state --- */}
      {loading ? (
        <ActivityIndicator size="large" color="#18181B" style={{ flex: 1 }} />
      ) : filteredEvents.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No events found.</Text>
          <Text style={styles.emptySubText}>Try adjusting your search or filter.</Text>
        </View>
      ) : (
        <FlatList
          data={filteredEvents}
          renderItem={renderEventCard}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContainer}
          showsVerticalScrollIndicator={false}
        />
      )}
         <Link href="/organizeEvent" asChild>
                <TouchableOpacity style={styles.fab}>
                    <Ionicons name="add" size={32} color="white" />
                </TouchableOpacity>
            </Link>
    </SafeAreaView>
  );
}

// --- Add styles for the empty state ---
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAFAF9',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'white',
    borderRadius: 12,
    margin: 16,
    paddingHorizontal: 12,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 48,
    fontSize: 16,
  },
  filterContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  filterButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#e9ecef',
  },
  activeFilterButton: {
    backgroundColor: '#18181B',
  },
  filterButtonText: {
    color: '#495057',
    fontWeight: '600',
  },
  activeFilterButtonText: {
    color: 'white',
  },
  listContainer: {
    paddingHorizontal: 16,
    paddingBottom: 20,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  cardDate: {
    fontSize: 14,
    color: '#18181B',
    fontWeight: '600',
  },
  cardTags: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 10,
    marginRight: 8,
  },
  tagText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 12,
    marginLeft: 4,
  },
  cardDescription: {
    fontSize: 14,
    color: 'gray',
    marginBottom: 16,
    lineHeight: 20,
  },
  detailsButton: {
    backgroundColor: '#f1f3f5',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  detailsButtonText: {
    color: '#18181B',
    fontWeight: 'bold',
    fontSize: 14,
  },
  // --- New styles for empty container ---
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#555',
  },
  emptySubText: {
    fontSize: 14,
    color: 'gray',
    marginTop: 8,
    width: '100%',
    textAlign: 'center'
  },
  fab: {
        position: 'absolute',
        width: 60,
        height: 60,
        alignItems: 'center',
        justifyContent: 'center',
        right: 20,
        bottom: 20,
        backgroundColor: '#18181B',
        borderRadius: 30,
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 3.84,
    },
});