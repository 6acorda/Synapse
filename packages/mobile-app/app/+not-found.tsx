import { useRouter } from "expo-router"
import { StyleSheet, Text, View } from "react-native"

import { Button, EmptyState, ScreenView } from "@/components/ui"

export default function NotFoundScreen() {
  const router = useRouter()

  return (
    <ScreenView>
      <View style={styles.wrap}>
        <EmptyState
          icon="compass"
          title="Página não encontrada"
          description="Esta página ainda não está disponível ou o link expirou."
        />
        <Button
          label="Voltar à página inicial"
          onPress={() => router.replace("/")}
        />
      </View>
    </ScreenView>
  )
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    paddingHorizontal: 18,
    justifyContent: "center",
    gap: 18,
  },
})
