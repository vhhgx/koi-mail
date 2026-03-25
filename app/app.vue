<script setup lang="ts">
import { Mail, Search, Archive, MoreVertical, Star, Settings, Moon, Sun, Monitor, Check, ChevronsUpDown } from 'lucide-vue-next'
import { useDark, useToggle } from '@vueuse/core'

const isDark = useDark()
const toggleDark = useToggle(isDark)

const accounts = ref([
  { id: 1, email: 'alex@lumina.dev', provider: 'Gmail', icon: Mail },
  { id: 2, email: 'work@company.com', provider: 'Outlook', icon: Mail },
])
const selectedAccount = ref(accounts.value[0])

const emails = ref([
  {
    id: 1,
    sender: 'Github',
    subject: 'Dependabot alert: bumps tailwindcss from 3.4.10 to 3.4.17',
    preview: 'Bumps tailwindcss from 3.4.10 to 3.4.17. Release notes... ',
    time: '10:42 AM',
    unread: true,
  },
  {
    id: 2,
    sender: 'Vercel',
    subject: 'Your deployment is ready',
    preview: 'Your deployment lumina-mail-prod has been successfully built...',
    time: '09:15 AM',
    unread: false,
  },
  {
    id: 3,
    sender: 'Linear',
    subject: 'Weekly update from Linear',
    preview: 'Here is what happened in your workspace this week...',
    time: 'Yesterday',
    unread: false,
  }
])

const selectedEmail = ref(emails.value[0])
</script>

<template>
  <div class="h-screen w-full bg-slate-50 dark:bg-[#0a0a0a] flex items-center justify-center p-4 sm:p-6 lg:p-8 transition-colors duration-300">
    <!-- Main Bento Container with enhanced gaps -->
    <div class="w-full max-w-[1600px] h-[90vh] flex flex-col lg:flex-row gap-4 lg:gap-6 overflow-hidden">

      <!-- Left Sidebar (Navigation & Accounts) -->
      <aside class="w-full lg:w-[280px] h-auto lg:h-full glass bento-card flex flex-col p-4 flex-shrink-0 z-20" v-motion-slide-visible-left>
        <div class="w-full flex items-center gap-3 mb-6">
          <div class="w-10 h-10 rounded-[14px] bg-indigo-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Mail class="w-5 h-5 text-white" />
          </div>
          <span class="font-bold text-xl tracking-tight bg-gradient-to-r from-zinc-800 to-zinc-500 dark:from-zinc-100 dark:to-zinc-400 bg-clip-text text-transparent">Lumina</span>
        </div>

        <!-- Account Switcher -->
        <div class="mb-6">
          <Select v-model="selectedAccount">
            <SelectTrigger class="w-full h-12 bg-white/50 dark:bg-white/5 border-border/50 hover:bg-white/80 dark:hover:bg-white/10 transition-colors rounded-xl">
              <div class="flex items-center gap-2 truncate">
                <component :is="selectedAccount.icon" class="w-4 h-4 text-muted-foreground" />
                <span class="truncate font-medium text-sm">{{ selectedAccount.email }}</span>
              </div>
            </SelectTrigger>
            <SelectContent class="rounded-xl border-border/50 backdrop-blur-xl bg-white/80 dark:bg-zinc-900/80">
              <SelectGroup>
                <SelectItem v-for="acc in accounts" :key="acc.id" :value="acc" class="rounded-lg cursor-pointer">
                  <div class="flex items-center gap-2">
                    <component :is="acc.icon" class="w-4 h-4 text-muted-foreground" />
                    <div class="flex flex-col">
                      <span class="text-sm font-medium">{{ acc.email }}</span>
                      <span class="text-xs text-muted-foreground">{{ acc.provider }}</span>
                    </div>
                  </div>
                </SelectItem>
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>

        <nav class="flex-1 w-full flex flex-col gap-1.5">
          <Button variant="secondary" class="w-full justify-start gap-3 h-10 rounded-xl bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 dark:bg-indigo-500/20 hover:bg-indigo-500/20 dark:hover:bg-indigo-500/30 transition-all">
            <Mail class="w-4 h-4" />
            <span>Inbox</span>
            <Badge variant="secondary" class="ml-auto bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-none">12</Badge>
          </Button>
          <Button variant="ghost" class="w-full justify-start gap-3 h-10 rounded-xl hover:bg-white/50 dark:hover:bg-white/10 transition-all text-muted-foreground hover:text-foreground">
            <Star class="w-4 h-4" />
            <span>Starred</span>
          </Button>
          <Button variant="ghost" class="w-full justify-start gap-3 h-10 rounded-xl hover:bg-white/50 dark:hover:bg-white/10 transition-all text-muted-foreground hover:text-foreground">
            <Archive class="w-4 h-4" />
            <span>Archive</span>
          </Button>
        </nav>

        <div class="mt-auto w-full pt-4 flex flex-col gap-2">
          <!-- Theme Toggle -->
          <div class="flex items-center justify-between p-2 rounded-xl bg-white/30 dark:bg-black/20 border border-border/50 backdrop-blur-sm">
            <span class="text-sm font-medium text-muted-foreground px-2">Theme</span>
            <div class="flex items-center gap-1">
              <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" :class="!isDark ? 'bg-white shadow-sm dark:bg-transparent' : ''" @click="isDark = false">
                <Sun class="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" class="h-8 w-8 rounded-lg" :class="isDark ? 'bg-zinc-800 shadow-sm text-white' : ''" @click="isDark = true">
                <Moon class="w-4 h-4" />
              </Button>
            </div>
          </div>

          <Button variant="ghost" class="w-full justify-start gap-3 h-10 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/50 dark:hover:bg-white/10 transition-all">
            <Settings class="w-4 h-4" />
            <span>Settings</span>
          </Button>
        </div>
      </aside>

      <!-- Middle Column (Email List) -->
      <section class="w-full lg:w-[420px] h-[400px] lg:h-full glass bento-card flex flex-col flex-shrink-0 z-10" v-motion-slide-visible-bottom :delay="100">
        <div class="p-4 border-b border-border/50 sticky top-0 z-10 bg-white/40 dark:bg-black/20 backdrop-blur-xl rounded-t-2xl">
          <div class="relative group">
            <Search class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground group-focus-within:text-indigo-500 transition-colors" />
            <Input class="pl-9 h-11 bg-white/60 dark:bg-white/5 border-border/50 focus-visible:ring-indigo-500 focus-visible:border-indigo-500 rounded-xl transition-all shadow-sm" placeholder="Search in mail..." />
          </div>
        </div>

        <ScrollArea class="flex-1">
          <div class="flex flex-col p-3 gap-2">
            <div
              v-for="(email, index) in emails"
              :key="email.id"
              v-motion
              :initial="{ opacity: 0, y: 20 }"
              :enter="{ opacity: 1, y: 0, transition: { delay: index * 50 } }"
              class="p-4 rounded-xl cursor-pointer transition-all duration-300 border group"
              :class="[
                selectedEmail?.id === email.id
                  ? 'bg-indigo-500/5 border-indigo-500/30 shadow-sm dark:bg-indigo-500/10'
                  : 'border-transparent hover:bg-white/80 dark:hover:bg-white/5 hover:border-border/80 hover:shadow-sm'
              ]"
              @click="selectedEmail = email"
            >
              <div class="flex items-start justify-between mb-2">
                <span class="font-semibold text-sm flex items-center gap-2" :class="selectedEmail?.id === email.id ? 'text-indigo-700 dark:text-indigo-300' : 'text-foreground'">
                  {{ email.sender }}
                  <span v-if="email.unread" class="w-2 h-2 rounded-full bg-indigo-500 animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.8)]" />
                </span>
                <span class="text-xs font-medium" :class="selectedEmail?.id === email.id ? 'text-indigo-600/70 dark:text-indigo-400/70' : 'text-muted-foreground'">{{ email.time }}</span>
              </div>
              <h4 class="text-sm font-medium mb-1.5 truncate pr-4" :class="email.unread ? 'text-foreground' : 'text-muted-foreground'">
                {{ email.subject }}
              </h4>
              <p class="text-xs line-clamp-2 leading-relaxed" :class="selectedEmail?.id === email.id ? 'text-indigo-900/60 dark:text-indigo-100/60' : 'text-muted-foreground'">
                {{ email.preview }}
              </p>
            </div>
          </div>
        </ScrollArea>
      </section>

      <!-- Right Column (Email Content) -->
      <main class="flex-1 h-[500px] lg:h-full glass bento-card flex flex-col relative overflow-hidden" v-motion-slide-visible-right :delay="200">
        <!-- Abstract background decoration -->
        <div class="absolute top-0 right-0 -mr-20 -mt-20 w-64 h-64 rounded-full bg-indigo-500/10 dark:bg-indigo-500/5 blur-3xl pointer-events-none"></div>

        <header class="h-16 border-b border-border/50 flex items-center justify-between px-4 lg:px-6 sticky top-0 bg-white/40 dark:bg-black/20 backdrop-blur-xl rounded-t-2xl z-10">
          <div class="flex items-center gap-1.5">
            <Button variant="ghost" size="icon" class="h-9 w-9 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
              <Archive class="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" class="h-9 w-9 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
              <Star class="w-4 h-4" />
            </Button>
          </div>
          <Button variant="ghost" size="icon" class="h-9 w-9 rounded-xl text-muted-foreground hover:text-foreground hover:bg-white/60 dark:hover:bg-white/10 transition-colors">
            <MoreVertical class="w-4 h-4" />
          </Button>
        </header>

        <ScrollArea class="flex-1 z-0">
          <div v-if="selectedEmail" class="p-6 lg:p-10 max-w-3xl mx-auto" v-motion-fade :key="selectedEmail.id">
            <h1 class="text-2xl lg:text-3xl font-bold tracking-tight mb-8 leading-tight text-foreground">{{ selectedEmail.subject }}</h1>

            <div class="flex items-center justify-between mb-10 p-4 rounded-2xl bg-white/40 dark:bg-white/5 border border-border/50 backdrop-blur-sm">
              <div class="flex items-center gap-4">
                <Avatar class="h-12 w-12 border-2 border-background shadow-sm">
                  <AvatarFallback class="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300 font-semibold text-lg">
                    {{ selectedEmail.sender.charAt(0) }}
                  </AvatarFallback>
                </Avatar>
                <div class="flex flex-col">
                  <div class="font-semibold text-sm text-foreground">{{ selectedEmail.sender }}</div>
                  <div class="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                    to me <span class="w-1 h-1 rounded-full bg-border inline-block"></span> {{ selectedAccount.email }}
                  </div>
                </div>
              </div>
              <div class="text-xs font-medium text-muted-foreground bg-white/50 dark:bg-white/5 px-3 py-1.5 rounded-lg border border-border/50">
                {{ selectedEmail.time }}
              </div>
            </div>

            <div class="prose dark:prose-invert max-w-none text-sm lg:text-base leading-loose text-foreground/90">
              <p>Hi there,</p>
              <p>This is a preview of the email content for <strong>{{ selectedEmail.subject }}</strong>. In the real application, this will be rendered securely using an iframe or DOMPurify to prevent XSS attacks.</p>
              <p>The layout follows the <span class="bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5 rounded-md font-medium">Bento Grid</span> style with smooth <code>backdrop-blur-md</code> and micro-interactions powered by Motion Vue.</p>
              <br/>
              <p>Best regards,<br/><span class="font-medium">{{ selectedEmail.sender }}</span></p>
            </div>
          </div>
          <div v-else class="h-full flex flex-col items-center justify-center text-muted-foreground gap-4 opacity-50">
            <Mail class="w-12 h-12 stroke-[1.5]" />
            <p class="text-sm font-medium">Select an email to read</p>
          </div>
        </ScrollArea>
      </main>

    </div>
  </div>
</template>

<style>
/* Geist/Inter style base configuration */
body {
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* Custom Scrollbar for better Webkit appearance */
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  @apply bg-border rounded-full;
}
::-webkit-scrollbar-thumb:hover {
  @apply bg-muted-foreground/50;
}
</style>