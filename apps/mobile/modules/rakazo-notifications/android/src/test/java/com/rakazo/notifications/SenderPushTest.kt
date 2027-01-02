package com.rakazo.notifications

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SenderPushTest {
  private fun push(kind: String = "message") = JSONObject(
    mapOf(
      "notificationTitle" to "Bot",
      "notificationBody" to "Reply preview",
      "botId" to "bot",
      "threadId" to "thread",
      "kind" to kind,
    )
  )

  @Test
  fun `a Legiara push without a session is dropped instead of handed to Expo`() {
    assertEquals(
      PushDisposition.DROP,
      SenderPush.disposition(push(), hasSession = { false }, settings = { NotificationSettings() }, openThread = { false }, foreground = { false }),
    )
  }

  @Test
  fun `a push with a session posts`() {
    assertEquals(
      PushDisposition.POST,
      SenderPush.disposition(push(), hasSession = { true }, settings = { NotificationSettings() }, openThread = { false }, foreground = { false }),
    )
  }

  @Test
  fun `a message without the Legiara push copy still goes to Expo without a session`() {
    assertEquals(
      PushDisposition.EXPO,
      SenderPush.disposition(JSONObject(mapOf("kind" to "other")), hasSession = { false }, settings = { NotificationSettings() }, openThread = { false }, foreground = { false }),
    )
  }

  @Test
  fun `a plain push, whose title Expo renders, still goes to Expo`() {
    // Registrations without sender support get Expo's own title and text beside this data.
    assertEquals(
      PushDisposition.EXPO,
      SenderPush.disposition(
        JSONObject(mapOf("botId" to "bot", "threadId" to "thread", "kind" to "completion")),
        hasSession = { true },
        settings = { NotificationSettings() },
        openThread = { false },
        foreground = { false },
      ),
    )
  }

  @Test
  fun `only an opted-in background push may play sound`() {
    val silent = push("help")
    val audible = push("help").put("notificationSound", true)
    assertFalse(SenderPush.shouldPlaySound(silent, foreground = false))
    assertFalse(SenderPush.shouldPlaySound(audible, foreground = true))
    assertTrue(SenderPush.shouldPlaySound(audible, foreground = false))
  }

  @Test
  fun `an open thread and finished foreground work stay quiet`() {
    assertEquals(
      PushDisposition.DROP,
      SenderPush.disposition(push(), hasSession = { true }, settings = { NotificationSettings() }, openThread = { true }, foreground = { false }),
    )
    assertEquals(
      PushDisposition.DROP,
      SenderPush.disposition(push("completion"), hasSession = { true }, settings = { NotificationSettings() }, openThread = { false }, foreground = { true }),
    )
    assertEquals(
      PushDisposition.POST,
      SenderPush.disposition(push("completion"), hasSession = { true }, settings = { NotificationSettings() }, openThread = { false }, foreground = { false }),
    )
  }

  @Test
  fun `each Settings switch drops its own pushes and leaves the others posting`() {
    val reply = push("completion").put("runId", "run").put("scheduled", false)
    val reminder = push("help").put("attention", false).put("scheduled", false)
    val routine = push("completion").put("runId", "run").put("scheduled", true)
    val question = push("help")
    val routineFailure = push("failure").put("scheduled", true)
    val teammate = push("completion")
    val fromOlderServer = push("completion").put("runId", "run")
    fun dropped(settings: NotificationSettings) =
      listOf(reply, reminder, routine, question, routineFailure, teammate, fromOlderServer).filter {
        SenderPush.disposition(it, hasSession = { true }, settings = { settings }, openThread = { false }, foreground = { false }) ==
          PushDisposition.DROP
      }

    assertEquals(emptyList<JSONObject>(), dropped(NotificationSettings()))
    assertEquals(listOf(reply, reminder), dropped(NotificationSettings(messages = false)))
    assertEquals(listOf(routine), dropped(NotificationSettings(scheduledTasks = false)))
    assertEquals(listOf(question, routineFailure), dropped(NotificationSettings(needsAttention = false)))
    assertEquals(
      listOf(reply, reminder, routine, fromOlderServer),
      dropped(NotificationSettings(messages = false, scheduledTasks = false)),
    )
  }
}
