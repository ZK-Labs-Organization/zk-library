export default defineAppConfig({
  lazyCodeLoading: 'requiredComponents',
  pages: [
    'pages/login/index',
    'pages/home/index',
    'pages/locate/index',
    'pages/patrol/index',
    'pages/inventory/index',
    'pages/ledger/index',
    'pages/quick-count/index',
    'pages/change-location/index',
    'pages/mine/index',
    'pages/search/index'
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: '图书定位盘点',
    navigationBarTextStyle: 'black'
  }
})
