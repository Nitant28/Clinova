async function test() {
  console.log('Sending login request...');
  const loginRes = await fetch('http://localhost:3000/api/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@demo.com', password: 'Admin@123' })
  });
  console.log('Login status:', loginRes.status);
  const data = await loginRes.json();
  console.log('Login response:', data);
  
  const cookies = loginRes.headers.get('set-cookie');
  console.log('Cookies set:', cookies);

  const dashboardRes = await fetch('http://localhost:3000/admin/dashboard', {
    headers: {
      'Cookie': 'medikiosk_admin_session=active_admin_session_token; medikiosk_demo_session=active_demo_session_token'
    },
    redirect: 'manual'
  });
  console.log('Dashboard status:', dashboardRes.status);
  console.log('Dashboard redirect location:', dashboardRes.headers.get('location'));
}
test();
