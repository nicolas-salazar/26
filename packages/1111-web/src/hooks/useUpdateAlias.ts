import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

export function useUpdateAlias() {
	const { currentUser } = useAuth();
	const queryClient = useQueryClient();

	return useMutation({
		mutationFn: (alias: string) => api.users.updateAlias(alias),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user", currentUser?.uid] });
		},
	});
}
