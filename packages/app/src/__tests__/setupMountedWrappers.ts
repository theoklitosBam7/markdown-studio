import { afterEach } from 'vite-plus/test'

import { unmountTrackedWrappers } from './testEnvironment'

afterEach(unmountTrackedWrappers)
