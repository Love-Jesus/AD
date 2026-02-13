import { useEffect, useState } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { doc, getDoc, collection, query, where, getDocs } from "firebase/firestore";

const isActiveTeamMemberStatus = (status?: string) => {
  if (!status) return true;
  return status !== 'removed' && status !== 'invited';
};

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      
      if (firebaseUser) {
        try {
          // First check teamMembers collection
          const teamMemberDoc = await getDoc(doc(db, "teamMembers", firebaseUser.uid));
          if (teamMemberDoc.exists() && isActiveTeamMemberStatus(teamMemberDoc.data()?.status)) {
            setTeamId(teamMemberDoc.data().teamId);
          } else {
            // Check if user owns any teams
            const teamsQuery = query(collection(db, "teams"), where("ownerId", "==", firebaseUser.uid));
            const teamsSnapshot = await getDocs(teamsQuery);
            if (!teamsSnapshot.empty) {
              setTeamId(teamsSnapshot.docs[0].id);
            } else {
              setTeamId(null);
            }
          }
        } catch (error) {
          console.error("Error fetching teamId:", error);
          setTeamId(null);
        }
      } else {
        setTeamId(null);
      }
      
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  return { user, teamId, loading };
}
