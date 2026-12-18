#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <UserNotifications/UserNotifications.h>
#include <arpa/inet.h>
#include <netinet/in.h>
#include <signal.h>
#include <sys/socket.h>
#include <unistd.h>

@interface AppDelegate : NSObject <NSApplicationDelegate, WKScriptMessageHandler, WKUIDelegate, UNUserNotificationCenterDelegate>
@property(nonatomic, strong) NSWindow *window;
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, strong) NSTask *serverTask;
@property(nonatomic, strong) NSStatusItem *statusItem;
@property(nonatomic, strong) NSMenuItem *statusPricesMenuItem;
@property(nonatomic, strong) NSMenuItem *statusAlertMenuItem;
@property(nonatomic, copy) NSString *statusPricesText;
@property(nonatomic, copy) NSString *statusAlertText;
@property(nonatomic, assign) NSInteger serverPort;
@property(nonatomic, assign) pid_t serverPid;
@end

@implementation AppDelegate

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
  [self log:@"didFinishLaunching"];
  [UNUserNotificationCenter currentNotificationCenter].delegate = self;
  [self setupMainMenu];
  [self setupStatusItem];
  [self applyApplicationIcon];
  [self requestNotificationPermission];
  [self startServer];
  [self createWindow];
}

- (void)applicationWillTerminate:(NSNotification *)notification {
  [self terminateServerProcess];
  if (self.serverTask && self.serverTask.isRunning) {
    [self.serverTask terminate];
  }
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
  return NO;
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)flag {
  if (flag) {
    [self.window makeKeyAndOrderFront:nil];
    return YES;
  }

  if (self.window) {
    [self.window makeKeyAndOrderFront:nil];
  } else {
    [self createWindow];
  }
  [NSApp activateIgnoringOtherApps:YES];
  return YES;
}

- (NSDictionary<NSString *, NSString *> *)loadEnvFile:(NSString *)path {
  NSString *content = [NSString stringWithContentsOfFile:path encoding:NSUTF8StringEncoding error:nil];
  if (content.length == 0) {
    return @{};
  }

  NSMutableDictionary *values = [NSMutableDictionary dictionary];
  NSArray *lines = [content componentsSeparatedByCharactersInSet:[NSCharacterSet newlineCharacterSet]];
  for (NSString *line in lines) {
    NSString *trimmed = [line stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (trimmed.length == 0 || [trimmed hasPrefix:@"#"]) {
      continue;
    }
    NSRange separator = [trimmed rangeOfString:@"="];
    if (separator.location == NSNotFound || separator.location == 0) {
      continue;
    }
    NSString *key = [[trimmed substringToIndex:separator.location] stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    NSString *value = [[trimmed substringFromIndex:separator.location + 1] stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
    if (([value hasPrefix:@"\""] && [value hasSuffix:@"\""]) || ([value hasPrefix:@"'"] && [value hasSuffix:@"'"])) {
      value = [value substringWithRange:NSMakeRange(1, value.length - 2)];
    }
    if (key.length > 0 && value.length > 0) {
      values[key] = value;
    }
  }
  return values;
}

- (void)startServer {
  [self log:@"startServer"];

  self.serverPort = [self availablePortStartingAt:38992];
  NSString *resourcesPath = [[NSBundle mainBundle] resourcePath];
  NSString *serverPath = [resourcesPath stringByAppendingPathComponent:@"app/.next/standalone/server.js"];
  NSString *serverDir = [resourcesPath stringByAppendingPathComponent:@"app/.next/standalone"];
  NSString *runtimeDir = [NSString stringWithFormat:@"/tmp/CryptoWatcher-next-%ld", (long)self.serverPort];
  NSString *runtimeServerPath = [runtimeDir stringByAppendingPathComponent:@"server.js"];
  NSString *nodePath = [self resolveNodePath];

  if (![[NSFileManager defaultManager] fileExistsAtPath:serverPath]) {
    [self presentError:@"Не найден встроенный Next server.js внутри приложения."];
    return;
  }

  if (nodePath.length == 0) {
    [self presentError:@"Node.js не найден. Нужна сборка со встроенным Node runtime."];
    return;
  }

  NSTask *task = [[NSTask alloc] init];
  NSString *logPath = @"/tmp/CryptoWatcher-native.log";
  NSString *pidPath = @"/tmp/CryptoWatcher-native.pid";
  [[NSData data] writeToFile:logPath atomically:YES];
  [[NSFileManager defaultManager] removeItemAtPath:pidPath error:nil];

  NSString *command = [NSString stringWithFormat:@"rm -rf %@ && /usr/bin/ditto %@ %@ && cd %@ && nohup %@ %@ >> %@ 2>&1 < /dev/null & echo $! > %@",
    [self shellQuote:runtimeDir],
    [self shellQuote:serverDir],
    [self shellQuote:runtimeDir],
    [self shellQuote:runtimeDir],
    [self shellQuote:nodePath],
    [self shellQuote:runtimeServerPath],
    [self shellQuote:logPath],
    [self shellQuote:pidPath]
  ];
  task.launchPath = @"/bin/zsh";
  task.arguments = @[@"-lc", command];
  task.currentDirectoryPath = @"/";
  NSMutableDictionary *environment = [@{
    @"NODE_ENV": @"production",
    @"HOSTNAME": @"127.0.0.1",
    @"PORT": [NSString stringWithFormat:@"%ld", (long)self.serverPort],
    @"PATH": @"/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  } mutableCopy];
  NSDictionary *fileEnvironment = [self loadEnvFile:[resourcesPath stringByAppendingPathComponent:@"app.env"]];
  for (NSString *key in fileEnvironment) {
    NSString *value = fileEnvironment[key];
    if (value.length > 0) {
      environment[key] = value;
    }
  }
  NSDictionary *parentEnvironment = [[NSProcessInfo processInfo] environment];
  NSArray *forwardedKeys = @[@"COINGECKO_DEMO_API_KEY", @"COINGLASS_API_KEY", @"FINNHUB_API_KEY", @"TELEGRAM_BOT_TOKEN", @"TELEGRAM_CHAT_ID"];
  for (NSString *key in forwardedKeys) {
    NSString *value = parentEnvironment[key];
    if (value.length > 0) {
      environment[key] = value;
    }
  }
  task.environment = environment;
  task.terminationHandler = ^(NSTask *finishedTask) {
    NSString *message = [NSString stringWithFormat:@"server-exited status=%d port=%ld", finishedTask.terminationStatus, (long)self.serverPort];
    [self log:message];
  };

  task.standardOutput = [NSFileHandle fileHandleWithNullDevice];
  task.standardError = [NSFileHandle fileHandleWithNullDevice];

  @try {
    [self log:[NSString stringWithFormat:@"launch-server port=%ld", (long)self.serverPort]];
    [task launch];
    self.serverTask = task;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      NSString *pidText = [NSString stringWithContentsOfFile:pidPath encoding:NSUTF8StringEncoding error:nil];
      self.serverPid = (pid_t)[pidText integerValue];
      [self log:[NSString stringWithFormat:@"server-pid=%d", self.serverPid]];
    });
  } @catch (NSException *exception) {
    [self presentError:[NSString stringWithFormat:@"Не удалось запустить локальный сервер: %@", exception.reason]];
  }
}

- (void)terminateServerProcess {
  NSString *pidPath = @"/tmp/CryptoWatcher-native.pid";
  NSString *pidText = [NSString stringWithContentsOfFile:pidPath encoding:NSUTF8StringEncoding error:nil];
  pid_t pid = self.serverPid > 0 ? self.serverPid : (pid_t)[pidText integerValue];
  if (pid > 0) {
    kill(pid, SIGTERM);
  }
  [[NSFileManager defaultManager] removeItemAtPath:pidPath error:nil];
  [[NSFileManager defaultManager] removeItemAtPath:@"/tmp/CryptoWatcher-agent.json" error:nil];
}

- (NSInteger)availablePortStartingAt:(NSInteger)startPort {
  for (NSInteger port = startPort; port < startPort + 200; port += 1) {
    int sock = socket(AF_INET, SOCK_STREAM, 0);
    if (sock < 0) {
      continue;
    }

    int yes = 1;
    setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_len = sizeof(addr);
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

    int result = bind(sock, (struct sockaddr *)&addr, sizeof(addr));
    close(sock);
    if (result == 0) {
      if (port != startPort) {
        [self log:[NSString stringWithFormat:@"base port busy, using port=%ld", (long)port]];
      }
      return port;
    }
  }

  return startPort;
}

- (void)createWindow {
  [self log:@"createWindow"];

  WKWebViewConfiguration *configuration = [[WKWebViewConfiguration alloc] init];
  configuration.websiteDataStore = [WKWebsiteDataStore defaultDataStore];
  WKUserContentController *contentController = [[WKUserContentController alloc] init];
  [contentController addScriptMessageHandler:self name:@"nativeNotify"];
  configuration.userContentController = contentController;
  self.webView = [[WKWebView alloc] initWithFrame:NSZeroRect configuration:configuration];
  self.webView.UIDelegate = self;
  self.webView.layer.backgroundColor = [[NSColor colorWithRed:0.06 green:0.08 blue:0.1 alpha:1.0] CGColor];

  self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1440, 920)
                                           styleMask:(NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable | NSWindowStyleMaskFullSizeContentView)
                                             backing:NSBackingStoreBuffered
                                               defer:NO];
  self.window.title = @"CryptoWatcher";
  self.window.minSize = NSMakeSize(1180, 720);
  self.window.releasedWhenClosed = NO;
  self.window.contentView = self.webView;
  [self.window center];
  [self.window makeKeyAndOrderFront:nil];

  [self clearWebCacheThenLoad];
}

- (void)clearWebCacheThenLoad {
  NSSet<NSString *> *cacheTypes = [NSSet setWithObjects:
    WKWebsiteDataTypeDiskCache,
    WKWebsiteDataTypeMemoryCache,
    WKWebsiteDataTypeOfflineWebApplicationCache,
    nil];
  NSDate *fromDate = [NSDate dateWithTimeIntervalSince1970:0];
  [[WKWebsiteDataStore defaultDataStore] removeDataOfTypes:cacheTypes modifiedSince:fromDate completionHandler:^{
    dispatch_async(dispatch_get_main_queue(), ^{
      [self waitForServerReadyAndLoadWithAttempts:0];
    });
  }];
}

- (void)waitForServerReadyAndLoadWithAttempts:(NSInteger)attempt {
  NSString *logPath = @"/tmp/CryptoWatcher-native.log";
  NSString *logContent = [NSString stringWithContentsOfFile:logPath encoding:NSUTF8StringEncoding error:nil] ?: @"";
  if ([logContent rangeOfString:@"Ready in"].location == NSNotFound) {
    if (attempt >= 80) {
      [self presentError:@"Локальный сервер приложения не дошел до Ready. Лог: /tmp/CryptoWatcher-native.log"];
      return;
    }

    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.25 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self waitForServerReadyAndLoadWithAttempts:attempt + 1];
    });
    return;
  }

  NSString *urlString = [NSString stringWithFormat:@"http://127.0.0.1:%ld/?nativeBuild=%@", (long)self.serverPort, [[NSUUID UUID] UUIDString]];
  NSURL *url = [NSURL URLWithString:urlString];
  NSURLSessionDataTask *task = [[NSURLSession sharedSession] dataTaskWithURL:url
                                                           completionHandler:^(NSData *data, NSURLResponse *response, NSError *error) {
    dispatch_async(dispatch_get_main_queue(), ^{
      if (!error) {
        [self log:[NSString stringWithFormat:@"server-ready port=%ld", (long)self.serverPort]];
        [self.webView loadRequest:[NSURLRequest requestWithURL:url]];
        return;
      }

      if (attempt >= 40) {
        [self presentError:@"Локальный сервер приложения не ответил. Лог: /tmp/CryptoWatcher-native.log"];
        return;
      }

      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        [self waitForServerReadyAndLoadWithAttempts:attempt + 1];
      });
    });
  }];
  [task resume];
}

- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message {
  if (![message.name isEqualToString:@"nativeNotify"]) {
    return;
  }

  if ([message.body isKindOfClass:[NSDictionary class]]) {
    if ([message.body[@"type"] isEqual:@"workspace-backup"]) {
      if (!message.frameInfo.isMainFrame || ![message.frameInfo.securityOrigin.host isEqualToString:@"127.0.0.1"]) return;
      NSString *content = [message.body[@"content"] isKindOfClass:[NSString class]] ? message.body[@"content"] : nil;
      if (!content || [content lengthOfBytesUsingEncoding:NSUTF8StringEncoding] > 2000000) return;
      NSSavePanel *panel = [NSSavePanel savePanel];
      panel.nameFieldStringValue = @"CryptoWatcher-workspace.json";
      [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result != NSModalResponseOK) return;
        NSError *error = nil;
        [content writeToURL:panel.URL atomically:YES encoding:NSUTF8StringEncoding error:&error];
        if (error) [self presentError:error.localizedDescription];
      }];
      return;
    }
    [self handleNativeBridgePayload:(NSDictionary *)message.body];
    return;
  }

  NSString *body = [message.body isKindOfClass:[NSString class]] ? (NSString *)message.body : @"Price alert";
  self.statusAlertText = body;
  [self updateStatusItemTitle];
  UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
  content.title = @"CryptoWatcher";
  content.body = body;
  content.sound = [UNNotificationSound defaultSound];
  NSString *identifier = [NSString stringWithFormat:@"price-alert-%@", [[NSUUID UUID] UUIDString]];
  UNNotificationRequest *request = [UNNotificationRequest requestWithIdentifier:identifier content:content trigger:nil];
  [[UNUserNotificationCenter currentNotificationCenter] addNotificationRequest:request withCompletionHandler:nil];
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)windowFeatures {
  NSURL *url = action.request.URL;
  if (!action.targetFrame && action.navigationType == WKNavigationTypeLinkActivated &&
      [url.scheme isEqualToString:@"https"] && [url.host isEqualToString:@"www.coinglass.com"]) {
    [[NSWorkspace sharedWorkspace] openURL:url];
  }
  return nil;
}

- (void)webView:(WKWebView *)webView runOpenPanelWithParameters:(WKOpenPanelParameters *)parameters initiatedByFrame:(WKFrameInfo *)frame completionHandler:(void (^)(NSArray<NSURL *> *))completionHandler {
  if (!frame.isMainFrame || ![frame.securityOrigin.host isEqualToString:@"127.0.0.1"]) { completionHandler(nil); return; }
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = NO;
  panel.canChooseFiles = YES;
  panel.allowsMultipleSelection = parameters.allowsMultipleSelection;
  [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
    completionHandler(result == NSModalResponseOK ? panel.URLs : nil);
  }];
}

- (void)handleNativeBridgePayload:(NSDictionary *)payload {
  NSString *type = [payload[@"type"] isKindOfClass:[NSString class]] ? payload[@"type"] : @"";
  if ([type isEqualToString:@"status"]) {
    NSDictionary *prices = [payload[@"prices"] isKindOfClass:[NSDictionary class]] ? payload[@"prices"] : @{};
    NSString *btc = [self statusPriceStringFromDictionary:prices key:@"BTC"];
    NSString *eth = [self statusPriceStringFromDictionary:prices key:@"ETH"];
    NSString *sol = [self statusPriceStringFromDictionary:prices key:@"SOL"];
    NSMutableArray<NSString *> *parts = [NSMutableArray array];
    if (btc.length > 0) {
      [parts addObject:[NSString stringWithFormat:@"BTC %@", btc]];
    }
    if (eth.length > 0) {
      [parts addObject:[NSString stringWithFormat:@"ETH %@", eth]];
    }
    if (sol.length > 0) {
      [parts addObject:[NSString stringWithFormat:@"SOL %@", sol]];
    }
    self.statusPricesText = parts.count > 0 ? [parts componentsJoinedByString:@"  "] : @"CryptoWatcher";
    id alert = payload[@"alert"];
    self.statusAlertText = [alert isKindOfClass:[NSString class]] ? (NSString *)alert : @"";
    [self updateStatusItemTitle];
  } else if ([type isEqualToString:@"alert"]) {
    NSString *body = [payload[@"body"] isKindOfClass:[NSString class]] ? payload[@"body"] : @"Price alert";
    self.statusAlertText = body;
    [self updateStatusItemTitle];
  } else if ([type isEqualToString:@"clearAlert"]) {
    self.statusAlertText = @"";
    [self updateStatusItemTitle];
  }
}

- (NSString *)stringValueFromDictionary:(NSDictionary *)dictionary key:(NSString *)key {
  id value = dictionary[key];
  if ([value isKindOfClass:[NSString class]]) {
    return value;
  }
  if ([value respondsToSelector:@selector(stringValue)]) {
    return [value stringValue];
  }
  return @"";
}

- (NSString *)statusPriceStringFromDictionary:(NSDictionary *)dictionary key:(NSString *)key {
  id value = dictionary[key];
  if ([value isKindOfClass:[NSDictionary class]]) {
    NSDictionary *price = (NSDictionary *)value;
    NSString *text = [self stringValueFromDictionary:price key:@"value"];
    NSString *direction = [self stringValueFromDictionary:price key:@"direction"];
    if (text.length == 0) {
      return @"";
    }
    NSString *arrow = @"↑";
    if ([direction isEqualToString:@"up"]) {
      arrow = @"↑";
    } else if ([direction isEqualToString:@"down"]) {
      arrow = @"↓";
    }
    return [NSString stringWithFormat:@"%@ %@", text, arrow];
  }
  return [self stringValueFromDictionary:dictionary key:key];
}

- (void)requestNotificationPermission {
  UNAuthorizationOptions options = UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge;
  [[UNUserNotificationCenter currentNotificationCenter] requestAuthorizationWithOptions:options completionHandler:^(BOOL granted, NSError *error) {
    [self log:[NSString stringWithFormat:@"notification-permission granted=%@ error=%@", granted ? @"yes" : @"no", error.localizedDescription ?: @"none"]];
  }];
}

- (NSString *)resolveNodePath {
  NSString *bundledNode = [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"runtime/node"];
  if ([[NSFileManager defaultManager] isExecutableFileAtPath:bundledNode]) {
    return bundledNode;
  }

  NSArray<NSString *> *candidates = @[
    @"/opt/homebrew/bin/node",
    @"/usr/local/bin/node",
    @"/usr/bin/node"
  ];

  for (NSString *candidate in candidates) {
    if ([[NSFileManager defaultManager] isExecutableFileAtPath:candidate]) {
      return candidate;
    }
  }

  return @"";
}

- (NSString *)shellQuote:(NSString *)value {
  NSString *escaped = [value stringByReplacingOccurrencesOfString:@"'" withString:@"'\\''"];
  return [NSString stringWithFormat:@"'%@'", escaped];
}

- (void)setupStatusItem {
  self.statusPricesText = @"CryptoWatcher";
  self.statusAlertText = @"";
  self.statusItem = [[NSStatusBar systemStatusBar] statusItemWithLength:NSVariableStatusItemLength];
  self.statusItem.button.title = @"CryptoWatcher";
  self.statusItem.button.font = [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium];

  NSMenu *menu = [[NSMenu alloc] initWithTitle:@"CryptoWatcher"];
  self.statusPricesMenuItem = [[NSMenuItem alloc] initWithTitle:@"Цены загружаются..." action:nil keyEquivalent:@""];
  [menu addItem:self.statusPricesMenuItem];
  self.statusAlertMenuItem = [[NSMenuItem alloc] initWithTitle:@"Нет активных alert" action:nil keyEquivalent:@""];
  [menu addItem:self.statusAlertMenuItem];
  [menu addItem:[NSMenuItem separatorItem]];
  NSMenuItem *openItem = [[NSMenuItem alloc] initWithTitle:@"Открыть CryptoWatcher" action:@selector(showMainWindow:) keyEquivalent:@""];
  openItem.target = self;
  [menu addItem:openItem];
  NSMenuItem *aboutItem = [[NSMenuItem alloc] initWithTitle:@"About CryptoWatcher" action:@selector(showAboutWindow:) keyEquivalent:@""];
  aboutItem.target = self;
  [menu addItem:aboutItem];
  [menu addItem:[[NSMenuItem alloc] initWithTitle:@"Quit CryptoWatcher" action:@selector(terminate:) keyEquivalent:@"q"]];
  self.statusItem.menu = menu;
}

- (void)updateStatusItemTitle {
  NSString *prices = self.statusPricesText.length > 0 ? self.statusPricesText : @"CryptoWatcher";
  NSString *title = prices;
  if (self.statusAlertText.length > 0) {
    title = [NSString stringWithFormat:@"%@  •  %@", prices, [self truncatedStatusText:self.statusAlertText maxLength:34]];
  }
  [self applyStatusTitle:[self truncatedStatusText:title maxLength:92]];
  self.statusPricesMenuItem.title = prices;
  self.statusAlertMenuItem.title = self.statusAlertText.length > 0 ? [NSString stringWithFormat:@"Alert: %@", self.statusAlertText] : @"Нет активных alert";
}

- (void)applyStatusTitle:(NSString *)title {
  if (!self.statusItem.button) {
    return;
  }

  NSMutableAttributedString *attributed = [[NSMutableAttributedString alloc] initWithString:title attributes:@{
    NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium],
    NSForegroundColorAttributeName: [NSColor labelColor]
  }];
  NSRegularExpression *regex = [NSRegularExpression regularExpressionWithPattern:@"[↑↓]" options:0 error:nil];
  NSArray<NSTextCheckingResult *> *matches = [regex matchesInString:title options:0 range:NSMakeRange(0, title.length)];
  for (NSTextCheckingResult *match in matches) {
    if (match.range.location == NSNotFound || match.range.length == 0) {
      continue;
    }
    NSString *segment = [title substringWithRange:match.range];
    NSColor *color = [NSColor secondaryLabelColor];
    if ([segment isEqualToString:@"↑"]) {
      color = [NSColor systemGreenColor];
    } else if ([segment isEqualToString:@"↓"]) {
      color = [NSColor systemRedColor];
    }
    [attributed addAttribute:NSForegroundColorAttributeName value:color range:match.range];
  }
  self.statusItem.button.attributedTitle = attributed;
}

- (NSString *)truncatedStatusText:(NSString *)text maxLength:(NSUInteger)maxLength {
  if (text.length <= maxLength) {
    return text;
  }
  return [[text substringToIndex:MAX(1, maxLength - 1)] stringByAppendingString:@"…"];
}

- (void)showMainWindow:(id)sender {
  if (!self.window) {
    [self createWindow];
  }
  [self.window makeKeyAndOrderFront:nil];
  [NSApp activateIgnoringOtherApps:YES];
}

- (void)setupMainMenu {
  NSMenu *mainMenu = [[NSMenu alloc] initWithTitle:@""];
  NSMenuItem *appMenuItem = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
  [mainMenu addItem:appMenuItem];

  NSMenu *appMenu = [[NSMenu alloc] initWithTitle:@"CryptoWatcher"];
  NSMenuItem *aboutItem = [[NSMenuItem alloc] initWithTitle:@"О CryptoWatcher" action:@selector(showAboutWindow:) keyEquivalent:@""];
  aboutItem.target = self;
  [appMenu addItem:aboutItem];
  [appMenu addItem:[NSMenuItem separatorItem]];
  [appMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Скрыть CryptoWatcher" action:@selector(hide:) keyEquivalent:@"h"]];
  [appMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Скрыть остальные" action:@selector(hideOtherApplications:) keyEquivalent:@"h"]];
  [appMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Показать все" action:@selector(unhideAllApplications:) keyEquivalent:@""]];
  [appMenu addItem:[NSMenuItem separatorItem]];
  [appMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Quit CryptoWatcher" action:@selector(terminate:) keyEquivalent:@"q"]];
  [appMenuItem setSubmenu:appMenu];

  NSMenuItem *editMenuItem = [[NSMenuItem alloc] initWithTitle:@"" action:nil keyEquivalent:@""];
  [mainMenu addItem:editMenuItem];
  NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"Edit"];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Undo" action:@selector(undo:) keyEquivalent:@"z"]];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Redo" action:@selector(redo:) keyEquivalent:@"Z"]];
  [editMenu addItem:[NSMenuItem separatorItem]];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Cut" action:@selector(cut:) keyEquivalent:@"x"]];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Copy" action:@selector(copy:) keyEquivalent:@"c"]];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Paste" action:@selector(paste:) keyEquivalent:@"v"]];
  [editMenu addItem:[[NSMenuItem alloc] initWithTitle:@"Select All" action:@selector(selectAll:) keyEquivalent:@"a"]];
  [editMenuItem setSubmenu:editMenu];

  [NSApp setMainMenu:mainMenu];
}

- (void)showAboutWindow:(id)sender {
  NSAlert *alert = [[NSAlert alloc] init];
  alert.messageText = @"CryptoWatcher";
  alert.informativeText = @"Локальный профессиональный скринер Binance Futures для отслеживания цены, объема, NATR 5/14, списка монет и realtime-графиков.\n\nИсходный код: github.com/Mestif/crypto-screener\nГрафики: TradingView Lightweight Charts™, Copyright (c) 2025 TradingView, Inc. https://www.tradingview.com/";
  alert.icon = [NSApp applicationIconImage];
  [alert addButtonWithTitle:@"OK"];
  [alert runModal];
}

- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions options))completionHandler {
  if (@available(macOS 11.0, *)) {
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionSound | UNNotificationPresentationOptionList);
  } else {
    completionHandler(UNNotificationPresentationOptionAlert | UNNotificationPresentationOptionSound);
  }
}

- (void)applyApplicationIcon {
  NSString *iconPath = [[NSBundle mainBundle] pathForResource:@"AppIcon" ofType:@"icns"];
  if (!iconPath) {
    iconPath = [[NSBundle mainBundle] pathForResource:@"AppIcon" ofType:@"png"];
  }
  if (!iconPath) {
    return;
  }
  NSImage *icon = [[NSImage alloc] initWithContentsOfFile:iconPath];
  if (icon) {
    [NSApp setApplicationIconImage:icon];
  }
}

- (void)presentError:(NSString *)message {
  NSAlert *alert = [[NSAlert alloc] init];
  alert.messageText = @"CryptoWatcher";
  alert.informativeText = message;
  [alert runModal];
}

- (void)log:(NSString *)message {
  NSString *line = [NSString stringWithFormat:@"CryptoWatcher: %@\n", message];
  NSData *data = [line dataUsingEncoding:NSUTF8StringEncoding];
  NSString *path = @"/tmp/CryptoWatcher-native.log";
  if (![[NSFileManager defaultManager] fileExistsAtPath:path]) {
    [[NSFileManager defaultManager] createFileAtPath:path contents:nil attributes:nil];
  }
  NSFileHandle *handle = [NSFileHandle fileHandleForWritingAtPath:path];
  [handle seekToEndOfFile];
  [handle writeData:data];
  [handle closeFile];
}

@end

int main(int argc, const char *argv[]) {
  @autoreleasepool {
    NSApplication *app = [NSApplication sharedApplication];
    AppDelegate *delegate = [[AppDelegate alloc] init];
    app.delegate = delegate;
    [app setActivationPolicy:NSApplicationActivationPolicyRegular];
    [app activateIgnoringOtherApps:YES];
    [app run];
  }
  return 0;
}
